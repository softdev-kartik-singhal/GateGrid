import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { parseCookie } from 'cookie';
import { HttpError } from '../../http/errors.js';
import { authenticate, credentials, login, logout, sessionMs, signUp } from './service.js';

export const sessionName = 'gategrid.sid';
export function currentActor(req: Request) {
  return authenticate(parseCookie(req.headers.cookie ?? '')[sessionName]);
}

export function authRoutes(secure: boolean) {
  const router = Router();
  const limited = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    legacyHeaders: false,
    standardHeaders: 'draft-8',
    handler: () => {
      throw new HttpError(429, 'TOO_MANY_REQUESTS');
    },
  });
  const options = { httpOnly: true, sameSite: 'strict' as const, secure, path: '/' };
  router.get('/me', async (req, res) => {
    const { userId, role } = await currentActor(req);
    res.json({ data: { userId, role } });
  });
  router.post('/register', limited, async (req, res) => {
    const profile = await signUp(credentials.parse(req.body));
    res.status(201).json({ data: profile });
  });
  router.post('/login', limited, async (req, res) => {
    const { token, profile } = await login(credentials.parse(req.body));
    res.cookie(sessionName, token, { ...options, maxAge: sessionMs }).json({ data: profile });
  });
  router.post('/logout', async (req, res) => {
    await logout(await currentActor(req));
    res.clearCookie(sessionName, options).status(204).end();
  });
  return router;
}
