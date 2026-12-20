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
  const name = 'Gwalior Tech Summit';
  const saved = await Event.findOne({ name, owner: owner.userId, closesAt: { $gt: new Date() } });
  const eventId =
    saved?._id ??
    new Types.ObjectId(
      (
        await createEvent(owner, randomUUID(), {
          name,
          category: 'Technology',
          venue: 'MITS Auditorium, Gwalior',
          description:
            'Meet student builders, explore live software demos and hear from engineers about taking a campus project from prototype to production.',
          capacity: 3,
          opensAt: new Date(Date.now() - 60000),
          closesAt: new Date(Date.now() + 86400000),
        })
      ).data.eventId,
    );
  await Event.updateOne({ _id: eventId }, { sample: true });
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

export async function seedCalendar() {
  const owner = await User.findOne({ email: organiserEmail, role: 'organiser' }).orFail();
  const samples = [
    [
      'Soundwave Sessions',
      'Music',
      'Baija Taal, Gwalior',
      'An evening of live indie sets by campus bands on the waterfront.',
    ],
    [
      'Design Assembly',
      'Design',
      'MITS Design Studio, Gwalior',
      'Bring a portfolio for live critiques and a hands-on typography lab.',
    ],
    [
      'Hack the Fort',
      'Technology',
      'MITS Innovation Hub, Gwalior',
      'Form a team and build an open-source tool for the city in one day.',
    ],
    [
      'Clay & Coffee',
      'Workshops',
      'Studio Courtyard, Gwalior',
      'Learn hand building and take home a piece of pottery. Materials included.',
    ],
    [
      'Campus Run Club',
      'Sports',
      'MITS Sports Ground, Gwalior',
      'Join a friendly five-kilometre loop. All running paces welcome.',
    ],
    [
      'Founders Meetup',
      'Community',
      'City Centre, Gwalior',
      'Meet local founders and share what you are building over coffee.',
    ],
  ] as const;
  for (const [i, [name, category, venue, description]] of samples.entries()) {
    const opensAt = new Date(Date.now() + (i + 1) * 2 * 86400000);
    opensAt.setUTCHours(11, 30, 0, 0);
    const closesAt = new Date(+opensAt + 4 * 3600000);
    if (
      !(await Event.exists({ owner: owner._id, name, sample: true, closesAt: { $gt: new Date() } }))
    ) {
      await Event.create({
        owner: owner._id,
        key: randomUUID(),
        name,
        category,
        venue,
        description,
        opensAt,
        closesAt,
        sample: true,
        capacity: 120,
        remaining: 120,
      });
    }
  }
}
