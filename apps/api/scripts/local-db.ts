import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startReplica } from './replica.js';

const path = resolve('.local/mongo');
await mkdir(path, { recursive: true, mode: 0o700 });
const replica = await startReplica(path, 27018);
console.log('Local GateGrid replica ready on port 27018. Stop with Ctrl+C.');
process.once('SIGINT', replica.stop);
process.once('SIGTERM', replica.stop);
