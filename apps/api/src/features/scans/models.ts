import { Schema, model } from 'mongoose';

export const decisions = [
  'accepted',
  'duplicate',
  'invalid',
  'wrong_event',
  'expired',
  'too_early',
  'revoked',
  'cancelled',
] as const;

const scans = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    gateId: { type: String, default: 'main' },
    scanId: { type: String, required: true },
    ticketId: { type: String, required: true },
    operator: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    client: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    capturedAt: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
    decision: { type: String, enum: decisions, required: true },
    canonical: { type: String, default: null },
  },
  { versionKey: false },
);
scans.index({ event: 1, scanId: 1 }, { unique: true });
scans.index(
  { event: 1, ticketId: 1 },
  { unique: true, partialFilterExpression: { decision: 'accepted' } },
);
scans.index({ event: 1, receivedAt: -1 });
export const Scan = model('Scan', scans);
