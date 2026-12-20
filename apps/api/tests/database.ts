import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, inject } from 'vitest';
import { connectDatabase } from '../src/config/database.js';

export function testDatabase() {
  const name = 'gategrid_test_' + randomUUID().replaceAll('-', '');
  beforeAll(async () => {
    await connectDatabase(
      inject('replicaBase') + '/' + name + '?replicaSet=rs0&directConnection=true',
    );
  }, 45000);
  afterAll(async () => {
    try {
      if (mongoose.connection.name === name && mongoose.connection.readyState === 1)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }, 30000);
}
