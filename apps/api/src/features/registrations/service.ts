import mongoose, { type Types, type ClientSession } from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { access } from '../events/catalog.js';
import { Event } from '../events/models.js';
import { Registration, Ticket } from './models.js';

async function existing(
  event: Types.ObjectId,
  attendee: Types.ObjectId,
  key: string,
  session: ClientSession,
) {
  const registration = await Registration.findOne({ event, key }).session(session);
  if (!registration) return;
  if (!registration.attendee.equals(attendee)) throw new HttpError(409, 'KEY_REUSED');
  const ticket = await Ticket.findOne({ registration: registration._id }).session(session);
  if (!ticket) throw new Error('Missing committed ticket');
  return { registrationId: registration.id, ticketId: ticket.ticketId };
}

export async function register(event: Types.ObjectId, attendee: Types.ObjectId, key: string) {
  return mongoose.connection.transaction(
    async (session) => {
      const replay = await existing(event, attendee, key, session);
      if (replay) return { data: replay, replay: true };
      if (await Registration.exists({ event, attendee }).session(session))
        throw new HttpError(409, 'ALREADY_REGISTERED');

      // Competing transactions write the same event. The driver retries a write conflict
      // with a fresh snapshot, so the predicate is evaluated against the winning state.
      const reserved = await Event.findOneAndUpdate(
        {
          ...(await access(attendee, session)),
          state: { $nin: ['draft', 'cancelled'] },
          _id: event,
          remaining: { $gt: 0 },
          closesAt: { $gt: new Date() },
        },
        { $inc: { remaining: -1 } },
        { session, returnDocument: 'after' },
      );
      if (!reserved) {
        const current = await Event.findOne({
          _id: event,
          state: { $ne: 'draft' },
          ...(await access(attendee, session)),
        })
          .session(session)
          .lean();
        if (!current) throw new HttpError(404, 'EVENT_NOT_FOUND');
        throw new HttpError(409, current.remaining === 0 ? 'SOLD_OUT' : 'REGISTRATION_CLOSED');
      }
      const registration = await new Registration({ event, attendee, key }).save({ session });
      const ticket = await new Ticket({
        event,
        registration: registration._id,
        validFrom: reserved.opensAt,
        validUntil: reserved.closesAt,
      }).save({ session });
      return {
        data: { registrationId: registration.id, ticketId: ticket.ticketId },
        replay: false,
      };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}
