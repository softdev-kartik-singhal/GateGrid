import mongoose, { Schema, model } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import { User, Session } from '../auth/models.js';
import type { Actor } from '../auth/service.js';
import { Event } from '../events/models.js';
import { Registration, Ticket } from '../registrations/models.js';
import { Conflict } from '../scans/models.js';

const auditSchema = new Schema(
  {
    account: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, enum: ['grant', 'revoke'], required: true },
    source: { type: String, enum: ['cli'], required: true },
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
      const user = await User.findById(account).select('verified admin').session(session);
      const grant = action === 'grant';
      if (!user || (grant && !user.verified)) throw new HttpError(409, 'ACCOUNT_UNAVAILABLE');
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

export async function overview(actor: Actor) {
  if (!actor.admin || !actor.verified) throw new HttpError(403, 'ADMIN_REQUIRED');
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
          accountSuffix: String(c.account).slice(-6),
        })),
      };
    },
    { readConcern: { level: 'snapshot' } },
  );
}
