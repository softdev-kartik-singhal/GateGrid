import mongoose from 'mongoose';
import { readEnv } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { seedSample, seedCalendar } from './sample.js';

try {
  const config = readEnv();
  const password = process.env.SEED_ORGANISER_PASSWORD;
  if (config.NODE_ENV !== 'development' || process.env.GATEGRID_SEED_ATLAS !== '1' || !password) {
    throw new Error('Explicit development seed required');
  }
  await connectDatabase(config.MONGODB_URI);
  const event = await seedSample(password);
  await seedCalendar();
  console.log('Synthetic event ready. Event ID', event);
} catch {
  console.error(
    'Seeding failed. Use GATEGRID_SEED_ATLAS=1 in development and set SEED_ORGANISER_PASSWORD to the original 15–128 character value.',
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
