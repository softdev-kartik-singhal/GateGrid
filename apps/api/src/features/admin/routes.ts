import { listReports, queueQuery, decideReport, reviewInput } from './reports.js';
import { Router } from 'express';
import { currentActor } from '../auth/routes.js';
import { overview, lookup, lookupInput, statusInput, changeStatus } from './service.js';

export const admin = Router();
admin.get('/overview', async (req, res) => {
  res.json({ data: await overview(await currentActor(req)) });
});
admin.post('/accounts/lookup', async (req, res) => {
  res.json({ data: await lookup(await currentActor(req), lookupInput.parse(req.body)) });
});
admin.post('/accounts/status', async (req, res) => {
  res.json({ data: await changeStatus(await currentActor(req), statusInput.parse(req.body)) });
});
admin.get('/reports', async (req, res) => {
  res.json({ data: await listReports(await currentActor(req), queueQuery.parse(req.query)) });
});
admin.post('/reports/review', async (req, res) => {
  const input = reviewInput.parse(req.body);
  const event = await decideReport(await currentActor(req), input);
  if (input.decision === 'cancel') req.app.locals.notifyEvent?.(event);
  res.status(204).end();
});
