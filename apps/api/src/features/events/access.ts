import { held } from './partitions.js';
import mongoose, { Schema, model, type Types } from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { User } from '../auth/models.js';
import type { Actor } from '../auth/service.js';
import { Event, Membership } from './models.js';
import { ownedEvent } from './service.js';

const history = new Schema(
  {
    event: { type: Schema.Types.ObjectId, required: true },
    sequence: { type: Number, required: true },
    actor: { type: Schema.Types.ObjectId, required: true },
    volunteer: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, enum: ['assign', 'reassign', 'remove'], required: true },
    from: String,
    to: String,
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
history.index({ event: 1, sequence: -1 }, { unique: true });
const AccessChange = model('AccessChange', history);

export function recentAccess(event: Types.ObjectId) {
  return AccessChange.find({ event })
    .sort({ sequence: -1 })
    .limit(20)
    .select('sequence action from to at volunteer -_id')
    .lean();
}

type Change =
  | { action: 'grant'; userId: Types.ObjectId }
  | { action: 'assign'; email: string; gateId: string }
  | { action: 'reassign'; membership: string; revision: number; gateId: string }
  | { action: 'remove'; membership: string; revision: number };

export function changeAccess(actor: Actor, event: Types.ObjectId, input: Change) {
  return mongoose.connection.transaction(
    async (session) => {
      const info = await ownedEvent(actor, event, session);
      if (input.action !== 'remove' && info.state === 'cancelled')
        throw new HttpError(409, 'EVENT_CANCELLED');
      const to =
        input.action === 'remove' ? undefined : input.action === 'grant' ? 'main' : input.gateId;
      if (to && to !== 'main' && !info.gates.some((g) => String(g._id) === to))
        throw new HttpError(400, 'INVALID_GATE');

      // Serialize owner edits, including first assignments racing on the same account.
      const updated = await Event.findByIdAndUpdate(
        event,
        { $inc: { accessSequence: 1 } },
        { session, returnDocument: 'after' },
      )
        .select('accessSequence')
        .orFail();
      const record = { event, sequence: updated.accessSequence, actor: actor.userId, to };
      if (input.action === 'grant' || input.action === 'assign') {
        const legacy = input.action === 'grant';
        const user = await User.findOne(
          legacy ? { _id: input.userId } : { email: input.email, verified: true },
        )
          .select('_id')
          .session(session);
        if (legacy && !user) throw new HttpError(404, 'USER_NOT_FOUND');
        if (!user || user._id.equals(actor.userId))
          throw new HttpError(400, 'VOLUNTEER_UNAVAILABLE');
        const filter = { event, user: user._id };
        const existing = await Membership.exists(filter).session(session);
        if (existing && !legacy) throw new HttpError(409, 'ALREADY_ASSIGNED');
        if (!existing) {
          await new Membership({ ...filter, gateId: to }).save({ session });
          await new AccessChange({ ...record, action: 'assign', volunteer: user._id }).save({
            session,
          });
        }
        return legacy ? { userId: user._id, role: 'volunteer' } : { assigned: true };
      }
      const member = await Membership.findOne({ _id: input.membership, event }).session(session);
      if (!member || member.revision !== input.revision)
        throw new HttpError(409, 'STALE_ASSIGNMENT');
      if (
        input.action === 'reassign' &&
        info.checkouts?.some((c) => held(c) && c.operator.equals(member.user))
      )
        throw new HttpError(409, 'GATE_CHECKED_OUT');
      await new AccessChange({
        ...record,
        action: input.action,
        volunteer: member.user,
        from: member.gateId,
      }).save({ session });
      if (input.action === 'remove') {
        await member.deleteOne({ session });
        return { removed: true };
      }
      member.gateId = input.gateId;
      member.revision++;
      member.set('client', undefined);
      member.set('boundUntil', undefined);
      await member.save({ session });
      return { assigned: true };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}
