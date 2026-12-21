import { assignedGate, held } from './partitions.js';
import { Scan, RosterReceipt } from '../scans/models.js';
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
      const { until: lease } = await requireScanner(actor, event, input.gateId, session);
      const info = await Event.findById(event).session(session).orFail();
      const exclusive = info.policy === 'exclusive';
      if (exclusive && info.checkouts.some((c) => held(c) && c.gateId === input.gateId))
        throw new HttpError(409, 'GATE_CHECKED_OUT');
      const login = await Session.findById(actor.sessionId).session(session);
      const issued = Date.now();
      if (!login || +login.expiresAt <= issued) throw new HttpError(401, 'UNAUTHENTICATED');
      if (
        (!exclusive && info.policy !== 'provisional') ||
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
      if (exclusive) {
        await Event.updateOne(
          { _id: event },
          { $pull: { checkouts: { activateBy: { $lte: new Date(issued) } } } },
          { session },
        );
        await Event.updateOne(
          { _id: event },
          {
            $push: {
              checkouts: {
                gateId: input.gateId,
                rosterId: id,
                operator: actor.userId,
                activateBy: new Date(Math.min(issued + 60000, expires)),
              },
            },
          },
          { session },
        );
      }
      const hashes = tickets
        .filter((t) => !exclusive || assignedGate(info, t.ticketId).id === input.gateId)
        .map((t) => fingerprint(id, t.ticketId));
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
        exclusive,
        eventId: String(event),
        operator: String(actor.userId),
        gateId: input.gateId,
        issued,
        expires,
        hashes: exclusive ? [] : hashes,
      };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

// Return ticket fingerprints only after the browser has durably saved the release handle.
export const activationInput = z.strictObject({ rosterId: z.uuidv4(), gateId });
export async function activate(
  actor: Actor,
  event: Types.ObjectId,
  input: z.infer<typeof activationInput>,
) {
  return mongoose.connection.transaction(
    async (session) => {
      await requireScanner(actor, event, input.gateId, session);
      const key = { ...input, operator: actor.userId };
      const activated = await Event.updateOne(
        {
          _id: event,
          state: 'published',
          checkouts: { $elemMatch: { ...key, activateBy: { $gt: new Date() } } },
        },
        { $unset: { 'checkouts.$.activateBy': 1 } },
        { session },
      );
      if (!activated.modifiedCount) throw new HttpError(409, 'CHECKOUT_EXPIRED');
      const receipt = await RosterReceipt.findOne({
        ...key,
        event,
        expires: { $gt: new Date() },
      }).session(session);
      if (!receipt) throw new HttpError(409, 'CHECKOUT_EXPIRED');
      return { hashes: receipt.hashes };
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

export const releaseInput = z.strictObject({
  rosterId: z.uuidv4(),
  count: z.int().min(0).max(limit),
});
export async function release(
  actor: Actor,
  event: Types.ObjectId,
  input: z.infer<typeof releaseInput>,
) {
  const filter = { event, operator: actor.userId, rosterId: input.rosterId };
  await mongoose.connection.transaction(
    async (session) => {
      const receipt = await RosterReceipt.findOne(filter).select('gateId').session(session);
      if (!receipt) throw new HttpError(403, 'SCANNER_NOT_ASSIGNED');
      const info = await Event.findById(event).select('checkouts').session(session).orFail();
      if (
        !info.checkouts.some(
          (c) => c.rosterId === input.rosterId && c.operator.equals(actor.userId),
        )
      )
        return;
      const confirmed = await Scan.countDocuments({ ...filter, decision: 'accepted' }).session(
        session,
      );
      const total = await Scan.countDocuments(filter).session(session);
      if (confirmed !== input.count || total !== confirmed)
        throw new HttpError(409, 'HANDOFF_BLOCKED');
      await Event.updateOne(
        { _id: event },
        { $pull: { checkouts: { rosterId: input.rosterId, operator: actor.userId } } },
        { session },
      );
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}
