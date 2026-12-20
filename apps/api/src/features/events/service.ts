import { createHash } from 'node:crypto';
import { category } from './catalog.js';
import { z } from 'zod';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { HttpError } from '../../http/errors.js';
import { isDuplicateKey } from '../../config/database.js';
import { User } from '../auth/models.js';
import type { Actor } from '../auth/service.js';
import { Ticket } from '../registrations/models.js';
import { Event, Membership } from './models.js';

export const timestamp = z.iso
  .datetime({ offset: true, precision: 3 })
  .transform((value) => new Date(value));
export const eventInput = z
  .strictObject({
    state: z.enum(['draft', 'published']).optional(),
    visibility: z.enum(['public', 'private']).optional(),
    invitations: z
      .array(z.string().trim().toLowerCase().max(254).pipe(z.email()))
      .max(50)
      .optional(),
    name: z.string().trim().min(1).max(120),
    category: category.optional(),
    venue: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    capacity: z.number().int().min(1).max(1000000),
    opensAt: timestamp,
    closesAt: timestamp,
  })
  .refine((v) => v.opensAt < v.closesAt);

function fingerprint(input: z.infer<typeof eventInput>) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        input.name,
        input.capacity,
        input.venue ?? 'Venue to be announced',
        input.description ?? '',
        input.category ?? 'Community',
        input.opensAt,
        input.closesAt,
        input.state ?? 'published',
        input.visibility ?? 'public',
        input.invitations ?? [],
      ]),
    )
    .digest('hex');
}
type Details = z.infer<typeof eventInput>;
type Principal = Pick<Actor, 'userId' | 'role'>;

export async function createEvent(actor: Principal, key: string, input: Details) {
  if (actor.role !== 'organiser') throw new HttpError(403, 'ORGANISER_REQUIRED');
  const owner = actor.userId;
  try {
    const event = await Event.create({
      ...input,
      original: fingerprint(input),
      state: input.state ?? 'published',
      visibility: input.visibility ?? 'public',
      invitations: input.invitations ?? [],
      category: input.category ?? 'Community',
      venue: input.venue ?? 'Venue to be announced',
      description: input.description ?? '',
      owner,
      key,
      remaining: input.capacity,
    });
    return { data: { eventId: event.id }, replay: false };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const saved = await Event.findOne({ owner, key });
    if (!saved) throw error;
    if (
      saved.original
        ? saved.original !== fingerprint(input)
        : (saved.state ?? 'published') !== (input.state ?? 'published') ||
          (saved.visibility ?? 'public') !== (input.visibility ?? 'public') ||
          JSON.stringify(saved.invitations ?? []) !== JSON.stringify(input.invitations ?? []) ||
          saved.name !== input.name ||
          saved.category !== (input.category ?? 'Community') ||
          saved.venue !== (input.venue ?? 'Venue to be announced') ||
          saved.description !== (input.description ?? '') ||
          saved.capacity !== input.capacity ||
          +saved.opensAt !== +input.opensAt ||
          +saved.closesAt !== +input.closesAt
    ) {
      throw new HttpError(409, 'KEY_REUSED');
    }
    return { data: { eventId: saved.id }, replay: true };
  }
}

export async function ownedEvent(
  actor: Actor,
  eventId: Types.ObjectId,
  session: ClientSession | null = null,
) {
  const event = await Event.findById(eventId).session(session).lean();
  if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND');
  if (!event.owner.equals(actor.userId)) throw new HttpError(403, 'EVENT_OWNER_REQUIRED');
  return event;
}

export async function addVolunteer(actor: Actor, eventId: Types.ObjectId, user: Types.ObjectId) {
  await ownedEvent(actor, eventId);
  if (!(await User.exists({ _id: user }))) throw new HttpError(404, 'USER_NOT_FOUND');
  const filter = { event: eventId, user };
  await Membership.updateOne(filter, { $setOnInsert: { role: 'volunteer' } }, { upsert: true });
  return { userId: user, role: 'volunteer' };
}

export async function requireScanner(
  actor: Actor,
  eventId: Types.ObjectId,
  session: ClientSession,
) {
  const event = await Event.findById(eventId).select('owner').session(session).lean();
  if (!event) throw new HttpError(404, 'EVENT_NOT_FOUND');
  if (event.owner.equals(actor.userId)) return;
  const assigned = await Membership.exists({
    event: eventId,
    user: actor.userId,
    role: 'volunteer',
  }).session(session);
  if (!assigned) throw new HttpError(403, 'SCANNER_NOT_ASSIGNED');
}

export async function summary(actor: Actor, eventId: Types.ObjectId) {
  return mongoose.connection.transaction(
    async (session) => {
      const event = await ownedEvent(actor, eventId, session);
      const confirmed = await Ticket.countDocuments({
        event: eventId,
        status: 'checked_in',
      }).session(session);
      return {
        name: event.name,
        capacity: event.capacity,
        remaining: event.remaining,
        registered: event.capacity - event.remaining,
        confirmed,
        policy: event.policy,
      };
    },
    { readConcern: { level: 'snapshot' } },
  );
}
