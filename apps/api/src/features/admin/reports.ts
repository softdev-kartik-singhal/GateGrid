import mongoose, { Schema, model, type Types } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../../http/errors.js';
import { isDuplicateKey } from '../../config/database.js';
import type { Actor } from '../auth/service.js';
import { access } from '../events/catalog.js';
import { Event } from '../events/models.js';
import { cancelEvent } from '../events/lifecycle.js';
import { requireAdmin } from './service.js';

const categories = ['misleading', 'safety', 'spam', 'other'] as const;
const reportSchema = new Schema(
  {
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    reporter: { type: Schema.Types.ObjectId, required: true },
    revision: { type: Number, required: true },
    name: { type: String, required: true },
    category: { type: String, enum: categories, required: true },
    details: { type: String, maxLength: 500, required: true },
    submitted: { type: Date, default: Date.now },
    decision: { type: String, enum: ['pending', 'dismiss', 'cancel'], default: 'pending' },
    reviewer: Schema.Types.ObjectId,
    reviewed: Date,
    rationale: { type: String, maxLength: 300 },
    reviewedRevision: Number,
  },
  { versionKey: false },
);
reportSchema.index({ event: 1, reporter: 1, revision: 1 }, { unique: true });
reportSchema.index({ decision: 1, submitted: 1, _id: 1 });
reportSchema.index({ reviewed: -1, _id: -1 });
const Report = model('EventReport', reportSchema);
const revision = z.int().nonnegative();
export const submission = z.strictObject({
  category: z.enum(categories),
  details: z.string().trim().min(1).max(500),
  revision,
});
export const queueQuery = z.strictObject({
  view: z.enum(['pending', 'history']).default('pending'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const reviewInput = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  decision: z.enum(['dismiss', 'cancel']),
  rationale: z.string().trim().min(1).max(300),
  revision,
});

export async function submitReport(
  actor: Actor,
  event: Types.ObjectId,
  input: z.infer<typeof submission>,
) {
  const listing = await Event.findOne({
    _id: event,
    state: 'published',
    ...(await access(actor.userId)),
  })
    .select('owner name revision')
    .lean();
  if (!listing) throw new HttpError(404, 'EVENT_NOT_FOUND');
  if (listing.owner.equals(actor.userId)) throw new HttpError(403, 'OWN_EVENT');
  if ((listing.revision ?? 0) !== input.revision) throw new HttpError(409, 'STALE_EDIT');
  try {
    await Report.create({ ...input, event, reporter: actor.userId, name: listing.name });
  } catch (error) {
    if (isDuplicateKey(error)) throw new HttpError(409, 'REPORT_EXISTS');
    throw error;
  }
}

type Listing = {
  owner: Types.ObjectId;
  name: string;
  state: string;
  revision: number;
  description: string;
  venue: string;
  opensAt: Date;
};
export async function listReports(actor: Actor, { view, page }: z.infer<typeof queueQuery>) {
  requireAdmin(actor);
  const pending = view === 'pending';
  const rows = await Report.find(
    pending ? { decision: 'pending' } : { reviewed: { $exists: true } },
  )
    .sort(pending ? { submitted: 1, _id: 1 } : { reviewed: -1, _id: -1 })
    .skip((page - 1) * 10)
    .limit(11)
    .populate<{ event: Listing }>('event', 'owner name state revision description venue opensAt')
    .lean();
  return {
    more: rows.length > 10,
    items: rows.slice(0, 10).map((row) => {
      const { owner, ...listing } = row.event;
      return {
        id: row._id,
        name: row.name,
        category: row.category,
        details: row.details,
        submitted: row.submitted,
        decision: row.decision,
        reviewed: row.reviewed,
        reviewerSuffix: row.reviewer?.toString().slice(-6),
        rationale: row.rationale,
        reportedRevision: row.revision,
        reviewedRevision: row.reviewedRevision,
        canReview: pending && !owner.equals(actor.userId) && !row.reporter.equals(actor.userId),
        listing: { ...listing, revision: listing.revision ?? 0 },
      };
    }),
  };
}

export async function decideReport(actor: Actor, input: z.infer<typeof reviewInput>) {
  requireAdmin(actor);
  return mongoose.connection.transaction(
    async (session) => {
      const report = await Report.findById(input.id).session(session);
      if (!report) throw new HttpError(404, 'REPORT_NOT_FOUND');
      if (report.decision !== 'pending') throw new HttpError(409, 'REPORT_REVIEWED');
      const event = await Event.findById(report.event)
        .select('owner revision state')
        .session(session)
        .orFail();
      if (report.reporter.equals(actor.userId) || event.owner.equals(actor.userId))
        throw new HttpError(403, 'INDEPENDENT_REVIEW');
      if ((event.revision ?? 0) !== input.revision) throw new HttpError(409, 'STALE_EDIT');
      if (input.decision === 'cancel') {
        if (event.state !== 'published') throw new HttpError(409, 'EVENT_CANCELLED');
        await cancelEvent(event._id, false, session);
      }
      report.set({
        decision: input.decision,
        rationale: input.rationale,
        reviewed: new Date(),
        reviewer: actor.userId,
        reviewedRevision: input.revision,
      });
      await report.save({ session });
      return String(report.event);
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}
