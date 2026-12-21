import mongoose from 'mongoose';
import { readEnv } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { command, changeAdmin } from '../src/features/admin/service.js';

const args = command.safeParse(process.argv.slice(2));
if (!args.success) {
  console.error('Usage: npm run admin -- grant|revoke <account-id>');
  process.exitCode = 1;
} else {
  try {
    await connectDatabase(readEnv().MONGODB_URI);
    const changed = await changeAdmin(args.data);
    console.log(
      changed ? 'Admin access updated. Sign in again.' : 'Access already matches. No changes.',
    );
  } catch {
    console.error(
      'Admin update failed. Check Atlas connectivity and the account ID. Grants require a verified account.',
    );
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
