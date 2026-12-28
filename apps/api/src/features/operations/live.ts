import type { Server as HttpServer } from 'node:http';
import type { Express } from 'express';
import { Server } from 'socket.io';
import { Types } from 'mongoose';
import { parseCookie } from 'cookie';
import { z } from 'zod';
import { sessionName } from '../auth/routes.js';
import { authenticate } from '../auth/service.js';
import { ownedEvent } from '../events/service.js';
import { Event, Membership } from '../events/models.js';
import { gateId, gates } from '../events/gates.js';
import { Station } from './report.js';

const subscription = z.strictObject({
  event: z.string().regex(/^[a-f0-9]{24}$/),
  gate: gateId.optional(),
});
const queue = z.number().int().min(0).max(1000000).nullable();

export function attachLive(server: HttpServer, app: Express, origin: string) {
  const io = new Server(server, {
    serveClient: false,
    transports: ['websocket'],
    maxHttpBufferSize: 4096,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  });
  const timers = new Map<string, NodeJS.Timeout>();
  function notify(id: string) {
    if (timers.has(id)) return;
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        io.to(id).emit('changed');
      }, 450),
    );
  }
  app.locals.notifyEvent = notify;
  io.use(async (socket, next) => {
    try {
      const { event, gate } = subscription.parse(socket.handshake.auth);
      const id = new Types.ObjectId(event);
      const token = parseCookie(socket.handshake.headers.cookie ?? '')[sessionName];
      async function check() {
        if (app.locals.starting) throw new Error('Unavailable');
        const actor = await authenticate(token);
        if (!gate) await ownedEvent(actor, id);
        else {
          const info = await Event.findById(id).select('gates owner state closesAt').lean();
          if (
            !info ||
            info.state !== 'published' ||
            info.closesAt <= new Date() ||
            !gates(info).some((g) => g.id === gate)
          )
            throw new Error('Unavailable');
          if (!info.owner.equals(actor.userId)) {
            const member = await Membership.findOne({
              event: id,
              user: actor.userId,
              gateId: gate,
              role: 'volunteer',
            }).lean();
            if (
              !member ||
              (member.client &&
                member.boundUntil &&
                member.boundUntil > new Date() &&
                !member.client.equals(actor.sessionId))
            )
              throw new Error('Unassigned');
          }
        }
        return actor;
      }
      const actor = await check();
      socket.data = { event, gate, check, client: actor.sessionId };
      next();
    } catch {
      next(new Error('Access denied'));
    }
  });
  io.on('connection', (socket) => {
    const { event, gate, client, check } = socket.data;
    if (!gate) void socket.join(event);
    const timer = setInterval(() => {
      void check().catch(() => socket.disconnect(true));
    }, 15000);
    let busy = false,
      last = 0;
    async function markOffline() {
      const result = await Station.updateOne(
        { event, client, connection: socket.id },
        { $unset: { connection: 1 }, $set: { pending: null } },
      );
      if (result.modifiedCount) notify(event);
    }
    if (gate)
      socket.on('heartbeat', async (value) => {
        const pending = queue.safeParse(value);
        if (!pending.success || busy || Date.now() - last < 1000) return;
        busy = true;
        last = Date.now();
        try {
          await check();
          if (!socket.connected) return;
          await Station.updateOne(
            { event, client },
            {
              $set: {
                gateId: gate,
                connection: socket.id,
                lastSeen: new Date(),
                pending: pending.data,
              },
            },
            { upsert: true },
          );
          if (!socket.connected) await markOffline();
          notify(event);
        } catch {
          socket.disconnect(true);
        } finally {
          busy = false;
        }
      });
    socket.on('disconnect', () => {
      clearInterval(timer);
      if (gate)
        void markOffline().catch(() => {
          /* The freshness deadline also expires this report. */
        });
    });
  });
  return io;
}
