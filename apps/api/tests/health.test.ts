import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readHttpEnv } from '../src/config/env.js';
import { testDatabase } from './database.js';

const config = readHttpEnv({ NODE_ENV: 'test' });
describe('foundation', () => {
  testDatabase();
  it('keeps data routes closed until startup checks finish', async () => {
    const app = createApp(config, async () => true);
    app.locals.starting = true;
    await request(app).get('/api/v1/health/live').expect(200);
    await request(app).get('/api/v1/health/ready').expect(503);
    await request(app).get('/api/v1/events').expect(503);
    app.locals.starting = false;
    await request(app).get('/api/v1/health/ready').expect(200);
    await request(app).get('/api/v1/events').expect(200);
  });
  it('answers liveness independently and marks a lost database unavailable', async () => {
    const app = createApp(config, async () => false);
    await request(app)
      .get('/api/v1/health/live')
      .expect(200, { data: { status: 'alive' } });
    const res = await request(app).get('/api/v1/health/ready').expect(503);
    expect(res.body.error).toEqual({
      code: 'DATABASE_UNAVAILABLE',
      requestId: res.headers['x-request-id'],
    });
  });
  it('keeps local HTTP assets on HTTP and preserves HTTPS upgrades elsewhere', async () => {
    for (const [origin, upgrade] of [
      ['http://127.0.0.1:4100', false],
      ['http://localhost:4100', false],
      ['https://localhost:4100', true],
      ['http://example.test', true],
    ] as const) {
      const app = createApp(readHttpEnv({ NODE_ENV: 'test', APP_ORIGIN: origin }));
      const response = await request(app).get('/api/v1/health/live').expect(200);
      const policy = response.headers['content-security-policy'];
      expect(policy).toContain("script-src 'self'");
      expect(policy?.includes('upgrade-insecure-requests')).toBe(upgrade);
    }
  });
  it('reports a real writable replica set', async () => {
    await request(createApp(config))
      .get('/api/v1/health/ready')
      .expect(200, { data: { status: 'ready' } });
  });
  it('rejects unsafe production config and invalid ports', () => {
    expect(() => readHttpEnv({ NODE_ENV: 'production' })).toThrow();
    expect(() => readHttpEnv({ PORT: '-1' })).toThrow();
  });
});
