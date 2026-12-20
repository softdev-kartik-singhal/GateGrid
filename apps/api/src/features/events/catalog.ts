import { z } from 'zod';
import type { Types } from 'mongoose';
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
const fields = 'name venue category description capacity remaining opensAt closesAt sample';
export async function catalogue(
  { q, category, page }: z.infer<typeof filters>,
  owner?: Types.ObjectId,
) {
  const filter = {
    ...(owner ? { owner } : { closesAt: { $gt: new Date() } }),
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
    .select(fields)
    .sort({ opensAt: 1, _id: 1 })
    .skip((page - 1) * 12)
    .limit(13)
    .lean();
  return { items: events.slice(0, 12), more: events.length > 12 };
}
export async function details(id: Types.ObjectId) {
  const event = await Event.findById(id).select(fields).lean();
  if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND');
  return event;
}
export async function tickets(attendee: Types.ObjectId) {
  const bookings = await Registration.find({ attendee }).select('_id').lean();
  return Ticket.find({ registration: { $in: bookings.map((b) => b._id) } })
    .select('event ticketId status validUntil')
    .populate('event', fields)
    .sort({ validFrom: -1 })
    .lean();
}
