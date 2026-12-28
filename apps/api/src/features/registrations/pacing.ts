import { HttpError } from '../../http/errors.js';

// Reduce competing transactions on one event within this API process.
// Other processes still race. MongoDB remains the only capacity authority.
const lanes = new Map<string, { tail: Promise<void>; depth: number }>();
export async function pace<T>(id: string, work: () => Promise<T>): Promise<T> {
  const lane = lanes.get(id) ?? { tail: Promise.resolve(), depth: 0 };
  if (lane.depth >= 64) throw new HttpError(429, 'TOO_MANY_REQUESTS');
  const prior = lane.tail;
  let release!: () => void;
  lane.tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  lane.depth++;
  lanes.set(id, lane);
  const queued = performance.now();
  try {
    await prior;
    if (performance.now() - queued > 5000) throw new HttpError(429, 'TOO_MANY_REQUESTS');
    return await work();
  } finally {
    release();
    if (--lane.depth === 0) lanes.delete(id);
  }
}
