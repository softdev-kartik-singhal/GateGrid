import { Schema, model } from 'mongoose';

const link = new Schema({ digest: String, expires: Date }, { _id: false });
const users = new Schema(
  {
    email: {
      type: String,
      lowercase: true,
      trim: true,
      required: true,
      maxLength: 254,
      unique: true,
    },
    reset: { type: link, select: false },
    verify: { type: link, select: false },
    version: { type: Number, default: 0 },
    suspended: { type: Boolean, default: false },
    admin: { type: Boolean, default: false },
    verified: { type: Boolean, default: false },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['attendee', 'organiser'], required: true, default: 'attendee' },
  },
  { timestamps: true, versionKey: false },
);

const sessions = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    version: { type: Number, default: 0 },
    digest: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

export const User = model('User', users);
export const Session = model('Session', sessions);
