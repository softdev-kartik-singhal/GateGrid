import { assignedGate } from './partitions.js';
import { z } from 'zod';
import { User } from '../auth/models.js';
import type { ClientSession, Types } from 'mongoose';
import { Event } from './models.js';
import { Registration, Ticket } from '../registrations/models.js';
import { HttpError } from '../../http/errors.js';
export const category = z.enum([
  'Technology',
  'Music',
  'Design',
  'Workshops',
  'Sports',
  'Community',
]);
export const filters = z.strictObject({
  q: z.string().trim().max(80).default(''),
  category: category.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
const fields =
  'name venue category description capacity remaining opensAt closesAt sample visibility state revision';
export async function catalogue(
  { q, category, page }: z.infer<typeof filters>,
  owner?: Types.ObjectId,
) {
  const filter = {
    ...(owner
      ? { owner }
      : {
          state: { $nin: ['draft' as const, 'cancelled' as const] },
          visibility: { $ne: 'private' as const },
          closesAt: { $gt: new Date() },
        }),
    ...(category ? { category } : {}),
    ...(q
      ? {
          $or: ['name', 'venue'].map((field) => ({
            [field]: { $regex: q.replace(/[^a-zA-Z0-9 ]/g, '\\$&'), $options: 'i' },
          })),
        }
      : {}),
  };
  const events = await Event.find(filter)
    .select(owner ? fields + ' invitations' : fields)
    .sort({ opensAt: 1, _id: 1 })
    .skip((page - 1) * 12)
    .limit(13)
    .lean();
  return { items: events.slice(0, 12), more: events.length > 12 };
}
export async function access(userId?: Types.ObjectId, session: ClientSession | null = null) {
  const user = userId
    ? await User.findById(userId).select('email verified').session(session).lean()
    : null;
  return {
    $or: [
      { visibility: { $ne: 'private' as const } },
      ...(user ? [{ owner: user._id }] : []),
      ...(user?.verified ? [{ invitations: user.email }] : []),
    ],
  };
}
export async function details(id: Types.ObjectId, userId?: Types.ObjectId) {
  const event = await Event.findOne({ _id: id, state: { $ne: 'draft' }, ...(await access(userId)) })
    .select(fields + ' owner')
    .lean();
  if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND');
  const { owner, ...listing } = event;
  return {
    ...listing,
    canReport: !!userId && event.state === 'published' && !owner.equals(userId),
  };
}
export async function tickets(attendee: Types.ObjectId) {
  const bookings = await Registration.find({ attendee }).select('_id').lean();
  const passes = await Ticket.find({ registration: { $in: bookings.map((b) => b._id) } })
    .select('event ticketId status validUntil')
    .populate<{ event: { policy: string; gates: { _id: Types.ObjectId; name: string }[] } }>(
      'event',
      fields + ' policy gates',
    )
    .sort({ validFrom: -1 })
    .lean();
  return passes.map((pass) => ({
    ...pass,
    ...(pass.event.policy === 'exclusive'
      ? { entryGate: assignedGate(pass.event, pass.ticketId).name }
      : {}),
  }));
}
