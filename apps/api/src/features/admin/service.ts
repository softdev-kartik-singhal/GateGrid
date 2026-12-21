import mongoose, { Schema, model } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import { User, Session } from '../auth/models.js';
import { credentials, type Actor } from '../auth/service.js';
import { Event } from '../events/models.js';
import { Registration, Ticket } from '../registrations/models.js';
import { Conflict } from '../scans/models.js';

const reasons = ['security', 'conduct', 'review'] as const;
const auditSchema = new Schema(
  {
    account: { type: Schema.Types.ObjectId, required: true },
    actor: Schema.Types.ObjectId,
    reason: { type: String, enum: reasons },
    action: { type: String, enum: ['grant', 'revoke', 'suspend', 'reactivate'], required: true },
    source: { type: String, enum: ['cli', 'admin'], required: true },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
auditSchema.index({ at: -1, _id: -1 });
const AdminChange = model('AdminChange', auditSchema);

export const command = z.tuple([z.enum(['grant', 'revoke']), z.string().regex(/^[0-9a-f]{24}$/)]);
// Only the database operator CLI calls this. There is no public role-change endpoint.
export async function changeAdmin([action, account]: z.infer<typeof command>) {
  return mongoose.connection.transaction(
    async (session) => {
      const user = await User.findById(account).select('verified admin suspended').session(session);
      const grant = action === 'grant';
      if (!user || (grant && (!user.verified || user.suspended)))
        throw new HttpError(409, 'ACCOUNT_UNAVAILABLE');
      if (!!user.admin === grant) return false;
      await User.updateOne(
        { _id: account },
        { $set: { admin: grant }, $inc: { version: 1 }, $unset: { reset: 1, verify: 1 } },
        { session },
      );
      await Session.deleteMany({ user: account }, { session });
      await new AdminChange({ account, action, source: 'cli' }).save({ session });
      return true;
    },
    { writeConcern: { w: 'majority' } },
  );
}

export function requireAdmin(actor: Actor) {
  if (!actor.admin || !actor.verified) throw new HttpError(403, 'ADMIN_REQUIRED');
}

export const lookupInput = credentials.pick({ email: true });
export const statusInput = z.strictObject({
  account: z.string().regex(/^[a-f0-9]{24}$/),
  version: z.int().nonnegative(),
  action: z.enum(['suspend', 'reactivate']),
  reason: z.enum(reasons),
});

export async function lookup(actor: Actor, input: z.infer<typeof lookupInput>) {
  requireAdmin(actor);
  const user = await User.findOne({ email: input.email })
    .select('email role verified suspended admin version')
    .lean();
  if (!user) throw new HttpError(404, 'ACCOUNT_NOT_FOUND');
  const gateHeld = await Event.exists({
    checkouts: {
      $elemMatch: {
        operator: user._id,
        $or: [{ activateBy: null }, { activateBy: { $gt: new Date() } }],
      },
    },
  });
  return {
    account: String(user._id),
    email: user.email,
    role: user.role,
    verified: !!user.verified,
    suspended: !!user.suspended,
    admin: !!user.admin,
    version: user.version ?? 0,
    gateHeld: !!gateHeld,
  };
}

export async function changeStatus(actor: Actor, input: z.infer<typeof statusInput>) {
  requireAdmin(actor);
  const { account, action, reason, version } = input;
  const suspended = action === 'suspend';
  return mongoose.connection.transaction(
    async (session) => {
      const user = await User.findById(account).select('admin suspended version').session(session);
      if (!user) throw new HttpError(404, 'ACCOUNT_NOT_FOUND');
      if (user.admin || user._id.equals(actor.userId))
        throw new HttpError(403, 'PROTECTED_ACCOUNT');
      if (user.version !== version || !!user.suspended === suspended)
        throw new HttpError(409, 'STALE_ACCOUNT');
      await User.updateOne(
        { _id: account },
        { $set: { suspended }, $inc: { version: 1 }, $unset: { reset: 1, verify: 1 } },
        { session },
      );
      await Session.deleteMany({ user: account }, { session });
      await new AdminChange({ account, action, reason, source: 'admin', actor: actor.userId }).save(
        { session },
      );
      return { suspended, version: version + 1 };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

export async function overview(actor: Actor) {
  requireAdmin(actor);
  return mongoose.connection.transaction(
    async (session) => {
      const at = new Date();
      const accounts = await User.countDocuments().session(session);
      const admins = await User.countDocuments({ verified: true, admin: true }).session(session);
      const openEvents = await Event.countDocuments({
        state: 'published',
        opensAt: { $lte: at },
        closesAt: { $gt: at },
      }).session(session);
      const registrations = await Registration.countDocuments().session(session);
      const admissions = await Ticket.countDocuments({ status: 'checked_in' }).session(session);
      const unresolved = await Conflict.countDocuments({ reviewedAt: null }).session(session);
      const changes = await AdminChange.find()
        .sort({ at: -1, _id: -1 })
        .limit(20)
        .session(session)
        .lean();
      return {
        at,
        accounts,
        admins,
        openEvents,
        registrations,
        admissions,
        unresolved,
        changes: changes.map((c) => ({
          at: c.at,
          action: c.action,
          source: c.source,
          reason: c.reason,
          actorSuffix: c.actor?.toString().slice(-6),
          accountSuffix: String(c.account).slice(-6),
        })),
      };
    },
    { readConcern: { level: 'snapshot' } },
  );
}
