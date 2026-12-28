import { Schema, model } from 'mongoose';

const events = new Schema(
  {
    partitionVersion: { type: Number, default: 0 },
    checkouts: [
      {
        gateId: { type: String, required: true },
        activateBy: Date,
        rosterId: { type: String, required: true },
        operator: { type: Schema.Types.ObjectId, required: true },
      },
    ],
    accessSequence: { type: Number, default: 0 },
    waitSequence: { type: Number, default: 0 },
    gates: [{ name: { type: String, required: true }, key: { type: String, required: true } }],
    state: { type: String, enum: ['draft', 'published', 'cancelled'], default: 'published' },
    visibility: { type: String, enum: ['public', 'private'], default: 'public' },
    invitations: { type: [String], default: [] },
    revision: { type: Number, default: 0 },
    original: { type: String },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true },
    name: { type: String, trim: true, required: true, maxLength: 120 },
    category: { type: String, default: 'Community' },
    venue: { type: String, default: 'Venue to be announced' },
    description: { type: String, default: '' },
    sample: { type: Boolean, default: false },
    capacity: { type: Number, min: 1, max: 1000000, validate: Number.isInteger, required: true },
    remaining: { type: Number, min: 0, validate: Number.isInteger, required: true },
    opensAt: { type: Date, required: true },
    closesAt: { type: Date, required: true },
    policy: {
      type: String,
      enum: ['online_only', 'provisional', 'exclusive'],
      default: 'online_only',
      required: true,
    },
  },
  { timestamps: true, versionKey: false },
);
events.index({ owner: 1, key: 1 }, { unique: true });

events.index({ 'checkouts.operator': 1 }, { sparse: true });
events.index({ opensAt: 1, _id: 1 });
const memberships = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revision: { type: Number, default: 0 },
    gateId: { type: String, default: 'main' },
    client: { type: Schema.Types.ObjectId, ref: 'Session' },
    boundUntil: Date,
    role: { type: String, required: true, enum: ['volunteer'], default: 'volunteer' },
  },
  { timestamps: true, versionKey: false },
);
memberships.index({ event: 1, user: 1 }, { unique: true });

memberships.index({ user: 1 });
export const Event = model('Event', events);
export const Membership = model('Membership', memberships);
