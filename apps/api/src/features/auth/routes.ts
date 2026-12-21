import { z } from 'zod';
import { User } from './models.js';
import { issueLink, redeem, type Mailer } from './links.js';
import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { parseCookie } from 'cookie';
import { HttpError } from '../../http/errors.js';
import { authenticate, credentials, login, logout, sessionMs, signUp } from './service.js';

export const sessionName = 'gategrid.sid';
export function currentActor(req: Request) {
  return authenticate(parseCookie(req.headers.cookie ?? '')[sessionName]);
}

export function authRoutes(origin: string, send?: Mailer) {
  const secure = origin.startsWith('https://');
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
    const { userId, role, verified, admin } = await currentActor(req);
    res.json({ data: { userId, role, verified, admin } });
  });
  const token = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
  router.post('/forgot', limited, async (req, res) => {
    if (!send) throw new HttpError(503, 'MAIL_UNAVAILABLE');
    const { email } = credentials.pick({ email: true }).parse(req.body);
    await issueLink(email, 'reset', origin, send);
    res.status(202).json({ data: { requested: true } });
  });
  router.post('/verification', limited, async (req, res) => {
    if (!send) throw new HttpError(503, 'MAIL_UNAVAILABLE');
    const actor = await currentActor(req);
    const user = await User.findById(actor.userId).orFail();
    await issueLink(user.email, 'verify', origin, send);
    res.status(202).json({ data: { requested: true } });
  });
  router.post('/verify', limited, async (req, res) => {
    await redeem(z.strictObject({ token }).parse(req.body).token, {
      user: (await currentActor(req)).userId,
    });
    res.status(204).end();
  });
  router.post('/reset', limited, async (req, res) => {
    const input = z.strictObject({ token, password: credentials.shape.password }).parse(req.body);
    await redeem(input.token, { password: input.password });
    res.status(204).end();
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
