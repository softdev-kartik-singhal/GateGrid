import { Router } from 'express';
import { HttpError } from '../../http/errors.js';

export function healthRoutes(ready: () => Promise<boolean>) {
  const router = Router();
  router.get('/live', (_req, res) => {
    res.json({ data: { status: 'alive' } });
  });
  router.get('/ready', async (_req, res) => {
    if (!(await ready())) throw new HttpError(503, 'DATABASE_UNAVAILABLE');
    res.json({ data: { status: 'ready' } });
  });
  return router;
}
