import { Schema, model } from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { currentActor } from '../auth/routes.js';

const notices = new Schema(
  {
    registration: { type: Schema.Types.ObjectId, required: true, unique: true },
    attendee: { type: Schema.Types.ObjectId, required: true },
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    createdAt: { type: Date, default: Date.now },
    readAt: Date,
    preview: {
      type: String,
      enum: ['pending', 'written', 'skipped', 'failed'],
      default: 'pending',
    },
    attempts: { type: Number, default: 0 },
    due: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
notices.index({ attendee: 1, readAt: 1, createdAt: -1 });
notices.index({ preview: 1, due: 1 });
export const Notice = model('Notice', notices);
export const inbox = Router();
inbox.get('/', async (req, res) => {
  const { userId } = await currentActor(req);
  const rows = await Notice.find({ attendee: userId, readAt: null })
    .sort({ createdAt: -1 })
    .limit(20)
    .select('event createdAt')
    .populate<{ event: { name: string } | null }>('event', 'name')
    .lean();
  res.json({
    data: rows.map((row) => ({
      id: row._id,
      name: row.event?.name ?? 'Event',
      createdAt: row.createdAt,
    })),
  });
});
inbox.post('/:id/read', async (req, res) => {
  const { userId } = await currentActor(req);
  const id = z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .parse(req.params.id);
  z.strictObject({}).parse(req.body);
  await Notice.updateOne(
    { _id: id, attendee: userId, readAt: null },
    { $set: { readAt: new Date() } },
  );
  res.status(204).end();
});
