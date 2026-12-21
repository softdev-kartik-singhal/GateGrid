import { Schema, model } from 'mongoose';

export const decisions = [
  'accepted',
  'unverified',
  'policy_changed',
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
    rosterId: String,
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
scans.index(
  { event: 1, rosterId: 1, operator: 1, decision: 1 },
  { partialFilterExpression: { rosterId: { $exists: true } } },
);
export const Scan = model('Scan', scans);

const receipts = new Schema(
  {
    rosterId: { type: String, required: true, unique: true },
    operator: { type: Schema.Types.ObjectId, required: true },
    event: { type: Schema.Types.ObjectId, required: true },
    gateId: { type: String, required: true },
    issued: { type: Date, required: true },
    expires: { type: Date, required: true },
    hashes: [String],
  },
  { versionKey: false },
);
receipts.index({ expires: 1 }, { expireAfterSeconds: 7 * 86400 });
export const RosterReceipt = model('RosterReceipt', receipts);

const conflicts = new Schema(
  {
    event: { type: Schema.Types.ObjectId, required: true },
    scanId: { type: String, required: true },
    reviewedAt: Date,
    reviewer: Schema.Types.ObjectId,
  },
  { versionKey: false },
);
conflicts.index({ event: 1, scanId: 1 }, { unique: true });
conflicts.index({ event: 1, reviewedAt: 1, _id: -1 });
export const Conflict = model('Conflict', conflicts);
