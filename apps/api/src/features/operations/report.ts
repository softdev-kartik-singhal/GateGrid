import mongoose, { Schema, model, type Types } from 'mongoose';
import type { Actor } from '../auth/service.js';
import { ownedEvent } from '../events/service.js';
import { gates } from '../events/gates.js';
import { Scan, Conflict } from '../scans/models.js';

const stations = new Schema(
  {
    event: { type: Schema.Types.ObjectId, required: true },
    client: { type: Schema.Types.ObjectId, required: true },
    gateId: { type: String, required: true },
    connection: String,
    lastSeen: { type: Date, required: true },
    pending: { type: Number, min: 0, default: null },
  },
  { versionKey: false },
);
stations.index({ event: 1, client: 1 }, { unique: true });
stations.index({ lastSeen: 1 }, { expireAfterSeconds: 86400 });
export const Station = model('Station', stations);
const step = 300000;
type Counts = {
  _id: string;
  confirmed: number;
  duplicates: number;
  observed: number;
  reconciled: number;
};
export async function analytics(actor: Actor, event: Types.ObjectId) {
  return mongoose.connection.transaction(
    async (session) => {
      const info = await ownedEvent(actor, event, session);
      const now = Date.now();
      const start = now - 12 * step;
      const counts = await Scan.aggregate<Counts>([
        { $match: { event } },
        {
          $group: {
            _id: { $ifNull: ['$gateId', 'main'] },
            observed: { $sum: 1 },
            confirmed: { $sum: { $cond: [{ $eq: ['$decision', 'accepted'] }, 1, 0] } },
            duplicates: { $sum: { $cond: [{ $eq: ['$decision', 'duplicate'] }, 1, 0] } },
            reconciled: { $sum: { $cond: ['$rosterId', 1, 0] } },
          },
        },
      ]).session(session);
      const buckets = await Scan.aggregate<{ _id: number; count: number }>([
        {
          $match: {
            event,
            decision: 'accepted',
            receivedAt: { $gte: new Date(start), $lte: new Date(now) },
          },
        },
        {
          $group: {
            _id: {
              $min: [
                11,
                { $floor: { $divide: [{ $subtract: ['$receivedAt', new Date(start)] }, step] } },
              ],
            },
            count: { $sum: 1 },
          },
        },
      ]).session(session);
      const timeline = Array.from({ length: 12 }, (_, i) => ({
        from: new Date(start + i * step),
        count: buckets.find((b) => b._id === i)?.count ?? 0,
      }));
      const recent = await Scan.find({ event })
        .sort({ receivedAt: -1, _id: -1 })
        .limit(8)
        .select('decision receivedAt gateId rosterId')
        .session(session)
        .lean();
      const conflicts = await Conflict.countDocuments({ event }).session(session);
      const open = await Conflict.countDocuments({ event, reviewedAt: null }).session(session);
      const sessions = await Station.find({ event, lastSeen: { $gt: new Date(now - 86400000) } })
        .sort({ lastSeen: -1 })
        .session(session)
        .lean();
      const lanes = gates(info).map((g) => {
        const c = counts.find((row) => row._id === g.id);
        return {
          name: g.name,
          id: g.id,
          confirmed: c?.confirmed ?? 0,
          duplicates: c?.duplicates ?? 0,
          observed: c?.observed ?? 0,
          reconciled: c?.reconciled ?? 0,
        };
      });
      const name = (id: string) => lanes.find((g) => g.id === id)?.name ?? 'Main entrance';
      const sum = (field: keyof Omit<Counts, '_id'>) => lanes.reduce((n, g) => n + g[field], 0);
      return {
        asOf: new Date(now),
        name: info.name,
        capacity: info.capacity,
        registered: info.capacity - info.remaining,
        confirmed: sum('confirmed'),
        observed: sum('observed'),
        duplicates: sum('duplicates'),
        reconciled: sum('reconciled'),
        conflicts,
        open,
        gates: lanes,
        timeline,
        recent: recent.map((r) => ({
          gate: name(r.gateId),
          at: r.receivedAt,
          decision: r.decision,
          offline: !!r.rosterId,
        })),
        devices: sessions.map((s) => {
          const active = !!s.connection && now - s.lastSeen.getTime() < 45000;
          return {
            label: s._id.toString().slice(-6),
            gate: name(s.gateId),
            lastSeen: s.lastSeen,
            active,
            pending: active ? s.pending : null,
          };
        }),
      };
    },
    { readConcern: { level: 'snapshot' } },
  );
}

export function csv(data: Awaited<ReturnType<typeof analytics>>) {
  // Prefix every untrusted label with fixed text so spreadsheet cells cannot start with a formula.
  const rows = [
    [
      'Scope',
      'Confirmed',
      'Observations',
      'Duplicates',
      'Reconciled',
      'Registered',
      'Capacity',
      'Conflicts',
      'Open conflicts',
      'Snapshot UTC',
    ],
    [
      'Event: ' + data.name,
      data.confirmed,
      data.observed,
      data.duplicates,
      data.reconciled,
      data.registered,
      data.capacity,
      data.conflicts,
      data.open,
      data.asOf.toISOString(),
    ],
    ...data.gates.map((g) => [
      'Gate: ' + g.name,
      g.confirmed,
      g.observed,
      g.duplicates,
      g.reconciled,
      '',
      '',
      '',
      '',
      data.asOf.toISOString(),
    ]),
  ];
  return (
    rows
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              String(value)
                .replace(/[\r\n]/g, ' ')
                .replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n') + '\r\n'
  );
}
