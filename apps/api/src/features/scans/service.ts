import { assignedGate, held } from '../events/partitions.js';
import { fingerprint } from '../events/roster.js';
import { Event } from '../events/models.js';
import { RosterReceipt, Conflict } from './models.js';
import mongoose, { type Types, type ClientSession } from 'mongoose';
import { z } from 'zod';
import { isDuplicateKey } from '../../config/database.js';
import { HttpError } from '../../http/errors.js';
import type { Actor } from '../auth/service.js';
import { gateId, requireScanner } from '../events/gates.js';
import { timestamp } from '../events/service.js';
import { Ticket } from '../registrations/models.js';
import { Scan, type decisions } from './models.js';

export const scanInput = z.strictObject({
  gateId: gateId.default('main'),
  scanId: z.uuidv4().toLowerCase(),
  ticketId: z.uuidv4().toLowerCase(),
  capturedAt: timestamp,
});
type ScanInput = z.infer<typeof scanInput>;
type Decision = { decision: (typeof decisions)[number]; canonical: string | null };

async function claim(
  event: Types.ObjectId,
  { ticketId, scanId }: ScanInput,
  session: ClientSession,
): Promise<Decision> {
  const now = new Date();
  const claimed = await Ticket.findOneAndUpdate(
    {
      event,
      ticketId,
      status: 'active',
      acceptedScanId: null,
      validFrom: { $lte: now },
      validUntil: { $gt: now },
    },
    { $set: { status: 'checked_in', acceptedScanId: scanId } },
    { session },
  );
  if (claimed) return { decision: 'accepted', canonical: scanId };

  const ticket = await Ticket.findOne({ ticketId }).session(session).lean();
  if (!ticket) return { decision: 'invalid', canonical: null };
  if (!ticket.event.equals(event)) return { decision: 'wrong_event', canonical: null };
  if (ticket.status === 'checked_in') {
    if (!ticket.acceptedScanId) throw new Error('Missing canonical claim');
    return { decision: 'duplicate', canonical: ticket.acceptedScanId };
  }
  if (ticket.status !== 'active') return { decision: ticket.status, canonical: null };
  if (ticket.validFrom > now) return { decision: 'too_early', canonical: null };
  if (ticket.validUntil <= now) return { decision: 'expired', canonical: null };
  throw new Error('Inconsistent ticket state');
}

async function verifyRoster(
  event: Types.ObjectId,
  actor: Actor,
  input: ScanInput,
  rosterId: string,
  session: ClientSession,
): Promise<Decision | null> {
  const receipt = await RosterReceipt.exists({
    event,
    rosterId,
    operator: actor.userId,
    gateId: input.gateId,
    issued: { $lte: input.capturedAt },
    expires: { $gt: input.capturedAt },
    hashes: fingerprint(rosterId, input.ticketId),
  }).session(session);
  if (!receipt) return { decision: 'unverified', canonical: null };
  const info = await Event.findById(event).select('policy').session(session).lean();
  return info?.policy === 'provisional' || info?.policy === 'exclusive'
    ? null
    : { decision: 'policy_changed', canonical: null };
}
export async function scan(
  event: Types.ObjectId,
  actor: Actor,
  input: ScanInput,
  rosterId?: string,
) {
  const receivedAt = new Date();
  const { scanId, ticketId, capturedAt } = input;
  async function processObservation(session: ClientSession) {
    const { info } = await requireScanner(actor, event, input.gateId, session);
    const saved = await Scan.findOne({ event, scanId }).session(session).lean();
    if (saved) {
      if (
        saved.rosterId !== rosterId ||
        !saved.operator.equals(actor.userId) ||
        (saved.gateId ?? 'main') !== input.gateId ||
        saved.ticketId !== ticketId ||
        +saved.capturedAt !== +capturedAt
      ) {
        throw new HttpError(409, 'SCAN_ID_REUSED');
      }
      return { scanId, decision: saved.decision, canonical: saved.canonical };
    }
    if (info.policy === 'exclusive') {
      if (assignedGate(info, ticketId).id !== input.gateId)
        throw new HttpError(409, 'WRONG_PARTITION');
      const checkout = info.checkouts?.find((c) => held(c) && c.gateId === input.gateId);
      if (
        rosterId
          ? !checkout ||
            checkout.activateBy ||
            checkout.rosterId !== rosterId ||
            !checkout.operator.equals(actor.userId)
          : !!checkout
      )
        throw new HttpError(409, 'GATE_CHECKED_OUT');
      // Conflict with a concurrent checkout or release, then re-evaluate on retry.
      await Event.updateOne({ _id: event }, { $inc: { partitionVersion: 1 } }, { session });
    }
    const refusal = rosterId ? await verifyRoster(event, actor, input, rosterId, session) : null;
    const result = refusal ?? (await claim(event, input, session));
    if (rosterId && result.decision !== 'accepted')
      await new Conflict({ event, scanId }).save({ session });
    await new Scan({
      event,
      scanId,
      ticketId,
      rosterId,
      gateId: input.gateId,
      operator: actor.userId,
      client: actor.sessionId,
      capturedAt,
      receivedAt,
      ...result,
    }).save({ session });
    return { scanId, ...result };
  }
  const run = () =>
    mongoose.connection.transaction(processObservation, {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
  try {
    return await run();
  } catch (error) {
    // Two inserts may compete even when neither observation updates a ticket
    // (e.g. concurrent retries for an unknown ID). Read the committed decision anew.
    if (isDuplicateKey(error)) return run();
    throw error;
  }
}
