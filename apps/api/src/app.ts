import { admin } from './features/admin/routes.js';
import { inbox } from './features/notifications/inbox.js';
import { fileURLToPath } from 'node:url';
import { localMail, type Mailer } from './features/auth/links.js';
import { authRoutes } from './features/auth/routes.js';
import { eventRoutes } from './features/events/routes.js';
import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pino } from 'pino';
import type { Config } from './config/env.js';
import { databaseReady } from './config/database.js';
import { errors, HttpError } from './http/errors.js';
import { healthRoutes } from './features/health/routes.js';

export function createApp(config: Config, ready = databaseReady, mail?: Mailer) {
  const app = express();
  const logger = pino({ enabled: config.NODE_ENV !== 'test' });
  app.disable('x-powered-by');
  const origin = new URL(config.APP_ORIGIN);
  // Safari can upgrade local scripts and styles to HTTPS even on an HTTP-only dev server.
  const localHttp =
    config.NODE_ENV !== 'production' &&
    origin.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  const websocketOrigin = (origin.protocol === 'https:' ? 'wss://' : 'ws://') + origin.host;
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'connect-src': ["'self'", websocketOrigin],
          ...(localHttp ? { 'upgrade-insecure-requests': null } : {}),
        },
      },
    }),
  );
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.set({ 'X-Request-Id': requestId, 'Cache-Control': 'no-store' });
    res.on('finish', () =>
      logger.info({ requestId, method: req.method, status: res.statusCode }, 'Request completed'),
    );
    next();
  });
  const web = fileURLToPath(new URL('../../web/dist/', import.meta.url));
  app.use(express.static(web, { fallthrough: true }));
  app.get(
    /^\/(forgot|verify|reset|events|login|signup|tickets|scanner|organise|admin)(\/.*)?$/,
    (_req, res, next) =>
      res.sendFile(web + 'index.html', (err) => {
        if (err) next(new HttpError(404, 'NOT_FOUND'));
      }),
  );
  app.use(
    '/api/v1/health',
    healthRoutes(async () => !app.locals.starting && (await ready())),
  );
  app.use('/api/v1', (_req, _res, next) => {
    if (app.locals.starting) throw new HttpError(503, 'DATABASE_UNAVAILABLE');
    next();
  });
  app.use(
    rateLimit({
      windowMs: 60000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: () => {
        throw new HttpError(429, 'TOO_MANY_REQUESTS');
      },
    }),
  );
  // Same-origin browser API. Custom headers force cross-origin preflight. No CORS grants.
  app.use((req, _res, next) => {
    if (!['HEAD', 'GET', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      if ((origin && origin !== config.APP_ORIGIN) || req.get('X-GateGrid') !== '1')
        throw new HttpError(403, 'REQUEST_ORIGIN_DENIED');
      if (!req.is('application/json')) throw new HttpError(415, 'JSON_REQUIRED');
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.use(
    '/api/v1/auth',
    authRoutes(
      config.APP_ORIGIN,
      mail ?? (config.NODE_ENV === 'development' ? localMail : undefined),
    ),
  );
  app.use('/api/v1/notifications', inbox);
  app.use('/api/v1/admin', admin);
  app.use('/api/v1/events', eventRoutes);
  app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND')));
  app.use(errors(logger));
  return app;
}
