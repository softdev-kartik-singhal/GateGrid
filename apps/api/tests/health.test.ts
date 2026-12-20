import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readEnv } from '../src/config/env.js';
import { testDatabase } from './database.js';

const config = readEnv({ NODE_ENV: 'test' });
describe('foundation', () => {
  testDatabase();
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
  it('reports a real writable replica set', async () => {
    await request(createApp(config))
      .get('/api/v1/health/ready')
      .expect(200, { data: { status: 'ready' } });
  });
  it('rejects unsafe production config and invalid ports', () => {
    expect(() => readEnv({ NODE_ENV: 'production' })).toThrow();
    expect(() => readEnv({ PORT: '-1' })).toThrow();
  });
});
