import { Schema, model } from 'mongoose';
import { randomUUID } from 'node:crypto';

const registrations = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    attendee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);
registrations.index({ event: 1, key: 1 }, { unique: true });
registrations.index({ event: 1, attendee: 1 }, { unique: true });

registrations.index({ attendee: 1 });
const tickets = new Schema(
  {
    ticketId: { type: String, default: () => randomUUID(), required: true, unique: true },
    registration: {
      type: Schema.Types.ObjectId,
      ref: 'Registration',
      required: true,
      unique: true,
    },
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    category: { type: String, enum: ['general'], required: true, default: 'general' },
    validFrom: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    status: {
      type: String,
      enum: ['active', 'cancelled', 'revoked', 'checked_in'],
      required: true,
      default: 'active',
    },
    acceptedScanId: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);
tickets.index({ event: 1, status: 1 });
tickets.index(
  { event: 1, acceptedScanId: 1 },
  { unique: true, partialFilterExpression: { acceptedScanId: { $type: 'string' } } },
);

export const Registration = model('Registration', registrations);
export const Ticket = model('Ticket', tickets);

const waiting = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    attendee: { type: Schema.Types.ObjectId, required: true },
    sequence: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
waiting.index({ event: 1, sequence: 1 }, { unique: true });
waiting.index({ attendee: 1, event: 1 }, { unique: true });
waiting.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Waiting = model('Waiting', waiting);
