import mongoose from 'mongoose';
import { readEnv } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { seedSample, seedCalendar } from './sample.js';

try {
  const config = readEnv();
  const password = process.env.SEED_ORGANISER_PASSWORD;
  if (
    config.NODE_ENV !== 'development' ||
    config.MONGODB_URI !== readEnv({}).MONGODB_URI ||
    !password
  ) {
    throw new Error('Local development only');
  }
  await connectDatabase(config.MONGODB_URI);
  const event = await seedSample(password);
  await seedCalendar();
  console.log('Synthetic event ready. Event ID', event);
} catch {
  console.error(
    'Seeding failed. Use the default local replica in development and set SEED_ORGANISER_PASSWORD to the original 15–128 character value.',
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
