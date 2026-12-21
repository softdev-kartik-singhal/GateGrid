import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { Session, User } from './models.js';
import { hashPassword } from './service.js';

export type Mailer = (email: string, link: string) => Promise<void>;
export const localMail: Mailer = async (email, link) => {
  await mkdir('.local/mail', { recursive: true, mode: 0o700 });
  await writeFile(
    '.local/mail/' + Date.now() + '-' + randomUUID() + '.txt',
    'To: ' + email + '\nGateGrid · Open within 15 minutes\n' + link + '\n',
    { mode: 0o600, flag: 'wx' },
  );
};
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function issueLink(
  email: string,
  purpose: 'verify' | 'reset',
  origin: string,
  send: Mailer,
) {
  const token = randomBytes(32).toString('base64url');
  const result = await User.updateOne(
    { email, suspended: { $ne: true } },
    { $set: { [purpose]: { digest: digest(token), expires: new Date(Date.now() + 900000) } } },
  );
  if (result.matchedCount) await send(email, origin + '/' + purpose + '#' + token);
}
export async function redeem(
  token: string,
  input: { user: mongoose.Types.ObjectId } | { password: string },
) {
  const hash = 'password' in input ? await hashPassword(input.password) : null;
  const purpose = hash ? 'reset' : 'verify';
  await mongoose.connection.transaction(async (session) => {
    const user = await User.findOneAndUpdate(
      {
        ...('user' in input ? { _id: input.user } : {}),
        suspended: { $ne: true },
        [purpose + '.digest']: digest(token),
        [purpose + '.expires']: { $gt: new Date() },
      },
      hash
        ? {
            $set: { passwordHash: hash, verified: true },
            $inc: { version: 1 },
            $unset: { reset: 1, verify: 1 },
          }
        : { $set: { verified: true }, $unset: { verify: 1 } },
      { session },
    );
    if (!user) throw new HttpError(400, 'LINK_INVALID');
    if (hash) await Session.deleteMany({ user: user._id }, { session });
  });
}
