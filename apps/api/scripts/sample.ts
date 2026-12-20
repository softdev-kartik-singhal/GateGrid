import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { User } from '../src/features/auth/models.js';
import { credentials, hashPassword, verifyCredentials } from '../src/features/auth/service.js';
import { createEvent } from '../src/features/events/service.js';
import { Event } from '../src/features/events/models.js';
import { Registration } from '../src/features/registrations/models.js';
import { register } from '../src/features/registrations/service.js';

export const organiserEmail = 'organiser@gategrid.example';
export async function seedSample(password: string) {
  const input = credentials.parse({ email: organiserEmail, password });
  if (!(await User.exists({ email: organiserEmail }))) {
    await User.create({
      email: organiserEmail,
      role: 'organiser',
      passwordHash: await hashPassword(input.password),
    });
  }
  const owner = await verifyCredentials(input);
  if (owner.role !== 'organiser') throw new Error('Refusing to promote an existing account');
  const name = 'Gwalior Campus Tech Day (synthetic)';
  const saved = await Event.findOne({ name, owner: owner.userId, closesAt: { $gt: new Date() } });
  const eventId =
    saved?._id ??
    new Types.ObjectId(
      (
        await createEvent(owner, randomUUID(), {
          name,
          capacity: 3,
          opensAt: new Date(Date.now() - 60000),
          closesAt: new Date(Date.now() + 86400000),
        })
      ).data.eventId,
    );
  for (const handle of ['aarav', 'isha']) {
    const email = handle + '@gategrid.example';
    const user =
      (await User.findOne({ email })) ??
      (await User.create({ email, passwordHash: await hashPassword(randomUUID()) }));
    if (!(await Registration.exists({ event: eventId, attendee: user._id })))
      await register(eventId, user._id, randomUUID());
  }
  return eventId.toString();
}
