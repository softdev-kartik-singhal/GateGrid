import { Schema, model } from 'mongoose';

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
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['attendee', 'organiser'], required: true, default: 'attendee' },
  },
  { timestamps: true, versionKey: false },
);

const sessions = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    digest: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

export const User = model('User', users);
export const Session = model('Session', sessions);
