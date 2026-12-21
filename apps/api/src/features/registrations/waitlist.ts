import { Notice } from '../notifications/inbox.js';
import { randomUUID } from 'node:crypto';
import mongoose, { type Types, type ClientSession } from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { Event } from '../events/models.js';
import { access } from '../events/catalog.js';
import { Waiting, Registration, Ticket } from './models.js';

export async function join(event: Types.ObjectId, attendee: Types.ObjectId) {
  return mongoose.connection.transaction(
    async (session) => {
      const filter = {
        _id: event,
        state: { $nin: ['draft', 'cancelled'] as const },
        ...(await access(attendee, session)),
      };
      const info = await Event.findOne(filter).session(session);
      if (!info) throw new HttpError(404, 'EVENT_NOT_FOUND');
      if (info.closesAt <= new Date()) throw new HttpError(409, 'REGISTRATION_CLOSED');
      if (await Registration.exists({ event, attendee }).session(session))
        throw new HttpError(409, 'ALREADY_REGISTERED');
      const previous = await Waiting.findOne({ event, attendee }).session(session);
      if (previous) return { id: previous.id };
      // Serialize new queue positions with capacity edits on the same event.
      const current = await Event.findOneAndUpdate(
        { ...filter, remaining: 0, closesAt: { $gt: new Date() } },
        { $inc: { waitSequence: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!current) throw new HttpError(409, 'SEATS_AVAILABLE');
      const entry = await new Waiting({
        event,
        attendee,
        sequence: current.waitSequence,
        expiresAt: current.closesAt,
      }).save({ session });
      return { id: entry.id };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

export async function positions(attendee: Types.ObjectId) {
  return Waiting.aggregate([
    { $match: { attendee, expiresAt: { $gt: new Date() } } },
    { $lookup: { from: 'events', localField: 'event', foreignField: '_id', as: 'info' } },
    { $unwind: '$info' },
    { $match: { 'info.state': { $nin: ['draft', 'cancelled'] } } },
    {
      $lookup: {
        from: Waiting.collection.name,
        let: { event: '$event', seq: '$sequence' },
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ['$event', '$$event'] }, { $lt: ['$sequence', '$$seq'] }] },
            },
          },
          { $count: 'n' },
        ],
        as: 'ahead',
      },
    },
    {
      $project: {
        _id: 0,
        id: '$_id',
        event: 1,
        name: '$info.name',
        expiresAt: 1,
        position: { $add: [1, { $ifNull: [{ $first: '$ahead.n' }, 0] }] },
      },
    },
  ]);
}

export async function promote(
  event: Types.ObjectId,
  available: number,
  opensAt: Date,
  closesAt: Date,
  session: ClientSession,
) {
  const rows = await Waiting.find({ event, expiresAt: { $gt: new Date() } })
    .sort({ sequence: 1 })
    .limit(available)
    .session(session)
    .lean();
  if (!rows.length) return 0;
  const registrations = await Registration.insertMany(
    rows.map((row) => ({ event, attendee: row.attendee, key: randomUUID() })),
    { session },
  );
  await Ticket.insertMany(
    registrations.map((r) => ({
      event,
      registration: r._id,
      validFrom: opensAt,
      validUntil: closesAt,
    })),
    { session },
  );
  await Notice.insertMany(
    registrations.map((r) => ({ registration: r._id, event, attendee: r.attendee })),
    { session },
  );
  await Waiting.deleteMany({ _id: { $in: rows.map((r) => r._id) } }, { session });
  return rows.length;
}
