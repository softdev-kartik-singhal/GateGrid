import type { Types } from 'mongoose';

// Only an unactivated reservation may expire automatically.
export function held(checkout: { activateBy?: Date | null }) {
  return !checkout.activateBy || +checkout.activateBy > Date.now();
}

// Gate order is frozen before the first registration. UUIDv4 starts with random bits.
export function assignedGate(
  event: { gates?: { _id: Types.ObjectId; name: string }[] },
  ticketId: string,
) {
  const gates = event.gates ?? [];
  const index = Number.parseInt(ticketId.slice(0, 8), 16) % (gates.length + 1);
  const gate = gates[index - 1];
  return gate ? { id: String(gate._id), name: gate.name } : { id: 'main', name: 'Main entrance' };
}
