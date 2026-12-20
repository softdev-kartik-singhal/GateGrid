import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { seedSample } from '../scripts/sample.js';
import { User } from '../src/features/auth/models.js';
import { Event } from '../src/features/events/models.js';
import { Ticket } from '../src/features/registrations/models.js';
import { testDatabase } from './database.js';

testDatabase();
it('reuses the seed without overwriting credentials or consuming extra seats', async () => {
  const password = randomUUID();
  const event = await seedSample(password);
  expect(await seedSample(password)).toBe(event);
  await expect(seedSample(randomUUID())).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  expect(await User.countDocuments()).toBe(3);
  expect(await Ticket.countDocuments({ event })).toBe(2);
  expect((await Event.findById(event))?.remaining).toBe(1);
}, 10000);
