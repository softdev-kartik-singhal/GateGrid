import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import type { Actor } from '../auth/service.js';
import { promote } from '../registrations/waitlist.js';
import { Ticket, Waiting } from '../registrations/models.js';
import { Event } from './models.js';
import { ownedEvent, eventInput } from './service.js';

const revision = z.number().int().nonnegative();
export const changeInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('cancel'), revision }),
  z.strictObject({ action: z.literal('save'), revision, event: eventInput }),
]);
export async function changeEvent(
  actor: Actor,
  id: Types.ObjectId,
  change: z.infer<typeof changeInput>,
) {
  return mongoose.connection.transaction(
    async (session) => {
      const old = await ownedEvent(actor, id, session);
      if (old.state === 'cancelled') {
        if (change.action === 'cancel') return { state: 'cancelled' };
        throw new HttpError(409, 'EVENT_CANCELLED');
      }
      if ((old.revision ?? 0) !== change.revision) throw new HttpError(409, 'STALE_EDIT');
      if (change.action === 'cancel') {
        await cancelEvent(id, old.state === 'draft', session);
        return { state: 'cancelled' };
      }
      const next = change.event;
      const booked = old.capacity - old.remaining;
      if (next.capacity < booked) throw new HttpError(409, 'BELOW_BOOKINGS');
      if (old.state !== 'draft' && next.state === 'draft')
        throw new HttpError(409, 'ALREADY_PUBLISHED');
      const visibility = next.visibility ?? old.visibility ?? 'public';
      const invitations = next.invitations ?? old.invitations ?? [];
      if (
        booked > 0 &&
        (+next.opensAt !== +old.opensAt ||
          +next.closesAt !== +old.closesAt ||
          visibility !== (old.visibility ?? 'public') ||
          old.invitations?.some((email) => !invitations.includes(email)))
      ) {
        throw new HttpError(409, 'TICKETS_ISSUED');
      }
      if (next.closesAt <= new Date()) throw new HttpError(409, 'EVENT_ENDED');
      // Reading and writing the event in one transaction keeps the booked count current on retry.
      const promoted =
        next.capacity > old.capacity
          ? await promote(id, next.capacity - booked, next.opensAt, next.closesAt, session)
          : 0;
      const state = next.state ?? old.state ?? 'published';
      await Event.updateOne(
        { _id: id },
        {
          $set: {
            ...next,
            state,
            visibility,
            invitations,
            remaining: next.capacity - booked - promoted,
          },
          $inc: { revision: 1 },
        },
        { session, runValidators: true },
      );
      return { state };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

export async function cancelEvent(id: Types.ObjectId, draft: boolean, session: ClientSession) {
  await Event.updateOne(
    { _id: id },
    {
      $set: {
        state: 'cancelled',
        ...(draft ? { visibility: 'private', invitations: [] } : {}),
      },
      $inc: { revision: 1 },
    },
    { session },
  );
  // An overlapping claim writes the same ticket and must resolve before either transaction commits.
  await Ticket.updateMany(
    { event: id, status: 'active' },
    { $set: { status: 'cancelled' } },
    { session },
  );
  await Waiting.deleteMany({ event: id }, { session });
}
