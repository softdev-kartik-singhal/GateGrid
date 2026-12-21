import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Types } from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { isDuplicateKey } from '../../config/database.js';
import { User, Session } from './models.js';

export const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(15).max(128),
});
export type Actor = {
  userId: Types.ObjectId;
  role: 'attendee' | 'organiser';
  admin?: boolean;
  verified: boolean;
  sessionId: Types.ObjectId;
};
export const sessionMs = 8 * 60 * 60 * 1000;

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, hash) => {
        if (error) reject(error);
        else resolve(hash);
      },
    );
  });
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt);
  return ['scrypt-v1', salt, hash.toString('hex')].join('$');
}

export async function signUp({ email, password }: z.infer<typeof credentials>) {
  try {
    const user = await User.create({ email, passwordHash: await hashPassword(password) });
    return { userId: user.id, role: user.role };
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'ACCOUNT_EXISTS');
    throw error;
  }
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export async function startSession(user: Types.ObjectId, version = 0) {
  const token = randomBytes(32).toString('base64url');
  await Session.create({
    user,
    version,
    digest: digest(token),
    expiresAt: new Date(Date.now() + sessionMs),
  });
  return token;
}
export async function verifyCredentials({ email, password }: z.infer<typeof credentials>) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const [version, salt, stored] = user?.passwordHash.split('$') ?? [];
  // Do the expensive derivation even for an unknown email.
  const candidate = await derive(password, salt ?? randomBytes(16).toString('hex'));
  const expected = Buffer.from(stored ?? '', 'hex');
  if (
    !user ||
    user.suspended ||
    version !== 'scrypt-v1' ||
    candidate.length !== expected.length ||
    !timingSafeEqual(candidate, expected)
  ) {
    throw new HttpError(401, 'INVALID_CREDENTIALS');
  }
  return {
    userId: user._id,
    role: user.role,
    version: user.version ?? 0,
    admin: !!user.admin && !!user.verified,
    verified: !!user.verified,
  };
}
export async function login(input: z.infer<typeof credentials>) {
  const { version, ...profile } = await verifyCredentials(input);
  return { token: await startSession(profile.userId, version), profile };
}
export async function authenticate(token: string | undefined): Promise<Actor> {
  const denied = new HttpError(401, 'UNAUTHENTICATED');
  if (!token || !/^[\w-]{43}$/.test(token)) throw denied;
  // TTL cleanup can be delayed. Expiration is checked at use time.
  const session = await Session.findOne({
    digest: digest(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session) throw denied;
  const user = await User.findById(session.user)
    .select('role verified version admin suspended')
    .lean();
  if (!user || user.suspended || (user.version ?? 0) !== (session.version ?? 0)) throw denied;
  return {
    userId: user._id,
    role: user.role,
    admin: !!user.admin && !!user.verified,
    verified: !!user.verified,
    sessionId: session._id,
  };
}
export async function logout(actor: Actor) {
  await Session.deleteOne({ _id: actor.sessionId });
}
