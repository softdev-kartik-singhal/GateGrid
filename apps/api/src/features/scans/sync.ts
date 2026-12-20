import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import type { Actor } from '../auth/service.js';
import { ownedEvent } from '../events/service.js';
import { Conflict, Scan } from './models.js';
import { scan, scanInput } from './service.js';

export const batchInput = z.strictObject({
  operator: z.string().regex(/^[a-f0-9]{24}$/),
  scans: z
    .array(scanInput.extend({ rosterId: z.uuidv4().toLowerCase() }))
    .min(1)
    .max(20)
    .refine((items) => new Set(items.map((i) => i.scanId)).size === items.length),
});
export async function sync(event: Types.ObjectId, actor: Actor, batch: z.infer<typeof batchInput>) {
  if (batch.operator !== String(actor.userId)) throw new HttpError(403, 'OPERATOR_CHANGED');
  const results = [];
  // An interrupted batch may already have committed a prefix. Every ID is independently replayable.
  for (const { rosterId, ...attempt } of batch.scans) {
    try {
      results.push(await scan(event, actor, attempt, rosterId));
    } catch (error) {
      if (!(error instanceof HttpError) || error.status >= 500) throw error;
      results.push({ scanId: attempt.scanId, error: error.code });
    }
  }
  return results;
}
export const reviewInput = z.strictObject({ scanId: z.uuidv4().toLowerCase() });
export async function review(event: Types.ObjectId, actor: Actor, scanId: string) {
  await ownedEvent(actor, event);
  const row =
    (await Conflict.findOneAndUpdate(
      { event, scanId, reviewedAt: null },
      { $set: { reviewedAt: new Date(), reviewer: actor.userId } },
      { returnDocument: 'after' },
    )) ?? (await Conflict.findOne({ event, scanId }));
  if (!row) throw new HttpError(404, 'CONFLICT_NOT_FOUND');
  return { scanId, reviewedAt: row.reviewedAt };
}
export const reviewQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export async function report(event: Types.ObjectId, actor: Actor, page: number) {
  return mongoose.connection.transaction(
    async (session) => {
      const info = await ownedEvent(actor, event, session);
      const total = await Conflict.countDocuments({ event }).session(session);
      const open = await Conflict.countDocuments({ event, reviewedAt: null }).session(session);
      const observed = await Scan.countDocuments({ event }).session(session);
      const confirmed = await Scan.countDocuments({ event, decision: 'accepted' }).session(session);
      const rows = await Conflict.find({ event })
        .sort({ reviewedAt: 1, _id: -1 })
        .skip((page - 1) * 20)
        .limit(20)
        .session(session)
        .lean();
      const details = await Scan.find({ event, scanId: { $in: rows.map((r) => r.scanId) } })
        .select('scanId decision canonical gateId receivedAt')
        .session(session)
        .lean();
      const winners = await Scan.find({
        event,
        scanId: { $in: details.flatMap((d) => (d.canonical ? [d.canonical] : [])) },
      })
        .select('scanId gateId')
        .session(session)
        .lean();
      const gate = (id: string) =>
        info.gates?.find((g) => String(g._id) === id)?.name ?? 'Main entrance';
      const items = rows.map((row) => {
        const record = details.find((d) => d.scanId === row.scanId)!;
        const winner = winners.find((w) => w.scanId === record.canonical);
        return {
          scanId: record.scanId,
          decision: record.decision,
          canonical: record.canonical,
          gate: gate(record.gateId),
          canonicalGate: winner ? gate(winner.gateId) : null,
          receivedAt: record.receivedAt,
          reviewedAt: row.reviewedAt ?? null,
        };
      });
      return { total, open, observed, confirmed, items };
    },
    { readConcern: { level: 'snapshot' } },
  );
}
