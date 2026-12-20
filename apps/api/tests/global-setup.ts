import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { startReplica, unusedPort } from '../scripts/replica.js';

declare module 'vitest' {
  interface ProvidedContext {
    replicaBase: string;
  }
}

// One server per run. Each suite connects to a separate random database.
export default async function setup(project: TestProject) {
  if (process.env.GATEGRID_TEST_COMPOSE === '1') {
    project.provide('replicaBase', 'mongodb://127.0.0.1:27018');
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), 'gategrid-'));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  try {
    const replica = await startReplica(dir, await unusedPort());
    project.provide('replicaBase', replica.base);
    return async () => {
      await replica.stop();
      await cleanup();
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
