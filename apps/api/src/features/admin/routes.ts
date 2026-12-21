import { Router } from 'express';
import { currentActor } from '../auth/routes.js';
import { overview } from './service.js';

export const admin = Router();
admin.get('/overview', async (req, res) => {
  res.json({ data: await overview(await currentActor(req)) });
});
