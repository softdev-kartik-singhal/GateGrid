import { RosterReceipt } from '../scans/models.js';
import { createHash, randomUUID } from 'node:crypto';
import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import { Session } from '../auth/models.js';
import type { Actor } from '../auth/service.js';
import { Ticket } from '../registrations/models.js';
import { Event } from './models.js';
import { gateId, requireScanner } from './gates.js';

export function fingerprint(id: string, ticketId: string) {
  return createHash('sha256')
    .update(id + ':' + ticketId)
    .digest('hex');
}
export const rosterInput = z.strictObject({ gateId });
const limit = 5000;

export function roster(actor: Actor, event: Types.ObjectId, input: z.infer<typeof rosterInput>) {
  return mongoose.connection.transaction(
    async (session) => {
      const lease = await requireScanner(actor, event, input.gateId, session);
      const info = await Event.findById(event).session(session).orFail();
      const login = await Session.findById(actor.sessionId).session(session);
      const issued = Date.now();
      if (!login || +login.expiresAt <= issued) throw new HttpError(401, 'UNAUTHENTICATED');
      if (
        info.policy !== 'provisional' ||
        info.state !== 'published' ||
        +info.opensAt > issued ||
        +info.closesAt <= issued
      )
        throw new HttpError(409, 'OFFLINE_DISABLED');
      const expires = Math.min(
        issued + 900000,
        +info.closesAt,
        +login.expiresAt,
        lease?.getTime() ?? Infinity,
      );
      const tickets = await Ticket.find({
        event,
        status: 'active',
        acceptedScanId: null,
        validFrom: { $lte: new Date(issued) },
        validUntil: { $gte: new Date(expires) },
      })
        .select('ticketId')
        .limit(limit + 1)
        .session(session)
        .lean();
      if (tickets.length > limit) throw new HttpError(409, 'ROSTER_TOO_LARGE');
      const id = randomUUID();
      const hashes = tickets.map((t) => fingerprint(id, t.ticketId));
      await new RosterReceipt({
        rosterId: id,
        event,
        operator: actor.userId,
        gateId: input.gateId,
        issued,
        expires,
        hashes,
      }).save({ session });
      return {
        id,
        eventId: String(event),
        operator: String(actor.userId),
        gateId: input.gateId,
        issued,
        expires,
        hashes,
      };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}
