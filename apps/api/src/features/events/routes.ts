import { pace } from '../registrations/pacing.js';
import { submission, submitReport } from '../admin/reports.js';
import { changeAccess } from './access.js';
import { join, positions } from '../registrations/waitlist.js';
import { Waiting } from '../registrations/models.js';
import { analytics, csv } from '../operations/report.js';
import { sync, batchInput, report, review, reviewInput, reviewQuery } from '../scans/sync.js';
import { activate, activationInput, roster, rosterInput, release, releaseInput } from './roster.js';
import { scannerEvents, manage, team, command } from './gates.js';
import { catalogue, details, filters, tickets } from './catalog.js';
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { changeEvent, changeInput } from './lifecycle.js';
import { currentActor } from '../auth/routes.js';
import { register } from '../registrations/service.js';
import { scan, scanInput } from '../scans/service.js';
import { createEvent, eventInput, summary } from './service.js';

const objectId = z
  .string()
  .regex(/^[0-9a-f]{24}$/i)
  .transform((id) => new Types.ObjectId(id));
const key = z.uuidv4().toLowerCase();
const volunteer = z.strictObject({ userId: objectId });
const empty = z.strictObject({});
export const eventRoutes = Router();
eventRoutes.post('/:event/reports', async (req, res) => {
  await submitReport(
    await currentActor(req),
    objectId.parse(req.params.event),
    submission.parse(req.body),
  );
  res.status(204).end();
});
eventRoutes.use('/:event', (req, res, next) => {
  const id = req.params.event;
  if (req.method !== 'GET' && /^[a-f0-9]{24}$/i.test(id)) {
    res.once('finish', () => {
      if (res.statusCode < 300) req.app.locals.notifyEvent?.(id.toLowerCase());
    });
  }
  next();
});
eventRoutes.get('/:event/analytics', async (req, res) => {
  res.json({ data: await analytics(await currentActor(req), objectId.parse(req.params.event)) });
});
eventRoutes.get('/:event/analytics.csv', async (req, res) => {
  const event = objectId.parse(req.params.event);
  const snapshot = await analytics(await currentActor(req), event);
  res
    .attachment('gategrid-' + event + '.csv')
    .type('text/csv')
    .send(csv(snapshot));
});
eventRoutes.get('/', async (req, res) => {
  res.json({ data: await catalogue(filters.parse(req.query)) });
});
eventRoutes.get('/owned', async (req, res) => {
  const actor = await currentActor(req);
  res.json({ data: await catalogue(filters.parse(req.query), actor.userId) });
});
eventRoutes.get('/waitlist', async (req, res) => {
  res.json({ data: await positions((await currentActor(req)).userId) });
});
eventRoutes.post('/:event/waitlist', async (req, res) => {
  const attendee = (await currentActor(req)).userId;
  const event = objectId.parse(req.params.event);
  const input = z
    .discriminatedUnion('action', [
      z.strictObject({ action: z.literal('join') }),
      z.strictObject({ action: z.literal('leave'), id: objectId }),
    ])
    .parse(req.body);
  if (input.action === 'join') {
    res.json({ data: await join(event, attendee) });
    return;
  }
  await Waiting.deleteOne({ _id: input.id, event, attendee });
  res.status(204).end();
});
eventRoutes.get('/tickets', async (req, res) => {
  res.json({ data: await tickets((await currentActor(req)).userId) });
});
eventRoutes.get('/scanner', async (req, res) => {
  res.json({ data: await scannerEvents(await currentActor(req)) });
});
eventRoutes.post('/:event/roster/activate', async (req, res) => {
  res.json({
    data: await activate(
      await currentActor(req),
      objectId.parse(req.params.event),
      activationInput.parse(req.body),
    ),
  });
});
eventRoutes.post('/:event/roster/release', async (req, res) => {
  await release(
    await currentActor(req),
    objectId.parse(req.params.event),
    releaseInput.parse(req.body),
  );
  res.status(204).end();
});
eventRoutes.post('/:event/roster', async (req, res) => {
  res.json({
    data: await roster(
      await currentActor(req),
      objectId.parse(req.params.event),
      rosterInput.parse(req.body),
    ),
  });
});
eventRoutes.get('/:event/team', async (req, res) => {
  res.json({ data: await team(await currentActor(req), objectId.parse(req.params.event)) });
});
eventRoutes.post('/:event/team', async (req, res) => {
  res.json({
    data: await manage(
      await currentActor(req),
      objectId.parse(req.params.event),
      command.parse(req.body),
    ),
  });
});
eventRoutes.get('/:event', async (req, res) => {
  const user = await currentActor(req).catch((error) => {
    if (error.status !== 401) throw error;
    return null;
  });
  res.json({ data: await details(objectId.parse(req.params.event), user?.userId) });
});
eventRoutes.post('/:event/change', async (req, res) => {
  res.json({
    data: await changeEvent(
      await currentActor(req),
      objectId.parse(req.params.event),
      changeInput.parse(req.body),
    ),
  });
});
eventRoutes.post('/', async (req, res) => {
  const result = await createEvent(
    await currentActor(req),
    key.parse(req.get('Idempotency-Key')),
    eventInput.parse(req.body),
  );
  res.status(result.replay ? 200 : 201).json({ data: result.data });
});
eventRoutes.get('/:event/summary', async (req, res) => {
  const data = await summary(await currentActor(req), objectId.parse(req.params.event));
  res.json({ data });
});
eventRoutes.put('/:event/volunteers', async (req, res) => {
  const actor = await currentActor(req);
  const data = await changeAccess(actor, objectId.parse(req.params.event), {
    action: 'grant',
    userId: volunteer.parse(req.body).userId,
  });
  res.json({ data });
});
eventRoutes.post('/:event/registrations', async (req, res) => {
  const actor = await currentActor(req);
  empty.parse(req.body);
  const id = objectId.parse(req.params.event);
  const requestKey = key.parse(req.get('Idempotency-Key'));
  const result = await pace(String(id), () => register(id, actor.userId, requestKey));
  res.status(result.replay ? 200 : 201).json({ data: result.data });
});
eventRoutes.post('/:event/scans', async (req, res) => {
  const actor = await currentActor(req);
  const data = await scan(objectId.parse(req.params.event), actor, scanInput.parse(req.body));
  res.json({ data });
});

eventRoutes.post('/:event/sync', async (req, res) => {
  res.json({
    data: await sync(
      objectId.parse(req.params.event),
      await currentActor(req),
      batchInput.parse(req.body),
    ),
  });
});
eventRoutes.get('/:event/conflicts', async (req, res) => {
  res.json({
    data: await report(
      objectId.parse(req.params.event),
      await currentActor(req),
      reviewQuery.parse(req.query).page,
    ),
  });
});
eventRoutes.post('/:event/conflicts/review', async (req, res) => {
  res.json({
    data: await review(
      objectId.parse(req.params.event),
      await currentActor(req),
      reviewInput.parse(req.body).scanId,
    ),
  });
});
