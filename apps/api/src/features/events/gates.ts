import { held } from './partitions.js';
import { z } from 'zod';
import type { ClientSession, Types } from 'mongoose';
import { Event, Membership } from './models.js';
import { ownedEvent } from './service.js';
import { changeAccess, recentAccess } from './access.js';
import { Session } from '../auth/models.js';
import type { Actor } from '../auth/service.js';
import { HttpError } from '../../http/errors.js';
import { Ticket } from '../registrations/models.js';

export const gateId = z.string().regex(/^(main|[a-f0-9]{24})$/);
const membership = z.string().regex(/^[a-f0-9]{24}$/);
const revision = z.int().nonnegative();
export const command = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('policy'),
    policy: z.enum(['online_only', 'provisional', 'exclusive']),
  }),
  z.strictObject({ action: z.literal('add'), name: z.string().trim().min(1).max(48) }),
  z.strictObject({
    action: z.literal('assign'),
    email: z.string().trim().toLowerCase().pipe(z.email()),
    gateId,
  }),
  z.strictObject({ action: z.literal('reassign'), membership, revision, gateId }),
  z.strictObject({ action: z.literal('remove'), membership, revision: revision.default(0) }),
  z.strictObject({ action: z.literal('revoke'), ticketId: z.uuidv4().toLowerCase() }),
]);

export function gates(event: { gates?: { _id: Types.ObjectId; name: string }[] }) {
  return [
    { id: 'main', name: 'Main entrance' },
    ...(event.gates ?? []).map((g) => ({ id: String(g._id), name: g.name })),
  ];
}
export async function team(actor: Actor, event: Types.ObjectId) {
  const info = await ownedEvent(actor, event);
  const members = await Membership.find({ event })
    .populate<{ user: { email: string; _id: Types.ObjectId } | null }>('user', 'email')
    .lean();
  return {
    checkedOut: info.checkouts?.filter(held).map((c) => c.gateId) ?? [],
    history: await recentAccess(event),
    policy: info.policy,
    gates: gates(info),
    members: members.map((m) => ({
      id: m._id,
      revision: m.revision ?? 0,
      userId: m.user?._id,
      gateId: m.gateId ?? 'main',
      email: m.user?.email ?? 'Removed user',
      boundUntil: m.boundUntil,
    })),
  };
}

export async function manage(actor: Actor, event: Types.ObjectId, input: z.infer<typeof command>) {
  if (input.action === 'assign' || input.action === 'remove' || input.action === 'reassign')
    return changeAccess(actor, event, input);
  const info = await ownedEvent(actor, event);
  if (info.state === 'cancelled') throw new HttpError(409, 'EVENT_CANCELLED');
  if (input.action === 'policy') {
    const changed = await Event.updateOne(
      {
        _id: event,
        state: 'published',
        policy: { $ne: 'exclusive' },
        ...(input.policy === 'exclusive' ? { $expr: { $eq: ['$remaining', '$capacity'] } } : {}),
      },
      { $set: { policy: input.policy } },
    );
    if (!changed.matchedCount) throw new HttpError(409, 'PARTITION_FIXED');
    return { policy: input.policy };
  }
  if (input.action === 'revoke') {
    const result = await Ticket.updateOne(
      { event, ticketId: input.ticketId, status: 'active' },
      { $set: { status: 'revoked' } },
    );
    if (!result.matchedCount) throw new HttpError(409, 'NO_ACTIVE_TICKET');
    return { revoked: true };
  }
  if (input.action === 'add') {
    const key = input.name.toLowerCase();
    if (key === 'main entrance') throw new HttpError(409, 'GATE_EXISTS');
    const added = await Event.updateOne(
      {
        _id: event,
        policy: { $ne: 'exclusive' },
        'gates.key': { $ne: key },
        'gates.30': { $exists: false },
      },
      { $push: { gates: { name: input.name, key } } },
    );
    if (!added.matchedCount) throw new HttpError(409, 'GATE_EXISTS');
    return { added: true };
  }
}
export async function scannerEvents(actor: Actor) {
  const positions = await Membership.find({ user: actor.userId }).lean();
  const events = await Event.find({
    state: { $nin: ['draft', 'cancelled'] },
    closesAt: { $gt: new Date() },
    $or: [{ owner: actor.userId }, { _id: { $in: positions.map((p) => p.event) } }],
  })
    .select('name gates owner opensAt policy')
    .sort({ opensAt: 1 })
    .lean();
  return events.map((event) => {
    const allowed = positions.find((p) => p.event.equals(event._id));
    return {
      id: event._id,
      name: event.name,
      policy: event.policy,
      gates: gates(event).filter(
        (g) => event.owner.equals(actor.userId) || g.id === (allowed?.gateId ?? 'main'),
      ),
    };
  });
}

export async function requireScanner(
  actor: Actor,
  event: Types.ObjectId,
  gate: string,
  session: ClientSession,
) {
  const info = await Event.findById(event)
    .select('owner gates state policy checkouts')
    .session(session)
    .lean();
  if (!info || info.state === 'draft') throw new HttpError(404, 'EVENT_NOT_FOUND');
  if (!gates(info).some((g) => g.id === gate)) throw new HttpError(403, 'INVALID_GATE');
  if (info.owner.equals(actor.userId)) return { info, until: undefined };
  const member = await Membership.findOne({ event, user: actor.userId, role: 'volunteer' }).session(
    session,
  );
  if (!member || member.gateId !== gate) throw new HttpError(403, 'SCANNER_NOT_ASSIGNED');
  const now = new Date();
  if (
    member.client &&
    member.boundUntil &&
    member.boundUntil > now &&
    !member.client.equals(actor.sessionId)
  ) {
    const live = await Session.exists({ _id: member.client, expiresAt: { $gt: now } }).session(
      session,
    );
    if (live) throw new HttpError(403, 'SCANNER_BOUND');
  }
  // Write the assignment inside the admission transaction so a concurrent removal conflicts.
  if (!member.client?.equals(actor.sessionId) || !member.boundUntil || member.boundUntil <= now) {
    member.client = actor.sessionId;
    member.boundUntil = new Date(+now + 4 * 3600000);
  }
  member.markModified('client');
  await member.save({ session });
  return { info, until: member.boundUntil };
}
