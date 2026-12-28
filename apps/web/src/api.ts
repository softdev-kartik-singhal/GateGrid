import { useSyncExternalStore } from 'react';
function watchConnection(refresh: () => void) {
  window.addEventListener('online', refresh);
  window.addEventListener('offline', refresh);
  return () => {
    window.removeEventListener('online', refresh);
    window.removeEventListener('offline', refresh);
  };
}
import { lockRoster } from './offline';
import { QueryClient, useQuery } from '@tanstack/react-query';
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } },
});
export type EventInfo = {
  _id: string;
  name: string;
  venue: string;
  description: string;
  category: string;
  opensAt: string;
  closesAt: string;
  remaining: number;
  capacity: number;
  sample: boolean;
  state?: 'draft' | 'published' | 'cancelled';
  visibility?: 'private' | 'public';
  invitations?: string[];
  revision?: number;
  canReport?: boolean;
};
export type Ticket = {
  entryGate?: string;
  event: EventInfo;
  ticketId: string;
  status: string;
  validUntil: string;
};
export type User = {
  admin?: boolean;
  verified: boolean;
  role: 'organiser' | 'attendee';
  userId: string;
};
export type Listing = { items: EventInfo[]; more: boolean };
export const categories = ['Technology', 'Music', 'Design', 'Workshops', 'Sports', 'Community'];
const messages: Record<string, string> = {
  CHECKOUT_EXPIRED: 'Reservation expired. Release this roster and check out again.',
  WRONG_PARTITION: 'Wrong gate. Check the entrance printed on the pass.',
  GATE_CHECKED_OUT: 'Offline scanner holds this gate. Sync and release it on the original device.',
  PARTITION_FIXED:
    'Choose exclusive entry before the first booking. Once chosen, gate layout and policy are fixed.',
  HANDOFF_BLOCKED:
    'Scan totals differ or a conflict needs attention. Hold entry and contact the organiser.',
  OFFLINE_DISABLED: 'Offline entry requires an open event with provisional admission enabled.',
  ROSTER_TOO_LARGE: 'Over 5,000 eligible tickets. Keep scanning online.',
  ALREADY_ASSIGNED: 'Already assigned. Use Reassign to change the gate or release the session.',
  STALE_ASSIGNMENT: 'This assignment changed. Review the current team before trying again.',
  VOLUNTEER_UNAVAILABLE: 'Enter the email of a different, verified GateGrid account.',
  SCANNER_BOUND: 'A different session is bound. Ask the organiser to reassign you.',
  SCANNER_NOT_ASSIGNED: 'No scanning access for this gate. Check your assignment.',
  INVALID_GATE: 'This gate is unavailable.',
  GATE_EXISTS: 'Use a unique gate name. Each event supports 32 gates.',
  NO_ACTIVE_TICKET: 'No active ticket with that ID for this event.',
  BELOW_BOOKINGS: 'Capacity cannot be lower than the booking count.',
  STALE_EDIT: 'This event changed. Reload before editing again.',
  OWN_EVENT: 'You cannot report your own event.',
  REPORT_EXISTS: 'You already reported this version of the event.',
  REPORT_REVIEWED: 'Another reviewer has recorded a decision. Reload reports.',
  INDEPENDENT_REVIEW: 'Another administrator must review this report.',
  EVENT_CANCELLED: 'This event has been cancelled.',
  TICKETS_ISSUED: 'Existing tickets require the original dates, visibility and invited addresses.',
  MAIL_UNAVAILABLE: 'Email delivery is unavailable in this environment.',
  LINK_INVALID: 'This link has expired or was already used. Request a new link.',
  PROTECTED_ACCOUNT: 'Administrator accounts are protected.',
  STALE_ACCOUNT: 'This account has changed.',
  ACCOUNT_NOT_FOUND: 'No account matches that email.',
  DATABASE_UNAVAILABLE: 'Database unavailable. GateGrid will retry automatically.',
  ACCOUNT_EXISTS: 'This email is registered. Sign in instead.',
  INVALID_CREDENTIALS: 'Check your email and password.',
  UNAUTHENTICATED: 'Please sign in again.',
  INVALID_INPUT: 'Check your entries and try again.',
  TOO_MANY_REQUESTS: 'Too many attempts. Please try again later.',
  SEATS_AVAILABLE: 'Seats are available. Reserve a ticket directly.',
  SOLD_OUT: 'The final seat has been taken.',
  ALREADY_REGISTERED: 'You already have a ticket for this event.',
  REGISTRATION_CLOSED: 'Registration has closed.',
  EVENT_NOT_FOUND: 'This event could not be found.',
};
export async function api<T>(
  path: string,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
): Promise<T> {
  if (['auth/login', 'auth/logout', 'auth/reset'].includes(path)) lockRoster();
  const response = await fetch(
    '/api/v1/' + path,
    body
      ? {
          method: 'POST',
          ...(signal ? { signal } : {}),
          headers: {
            'Content-Type': 'application/json',
            'X-GateGrid': '1',
            ...(key ? { 'Idempotency-Key': key } : {}),
          },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (response.status === 401) lockRoster();
  if (response.status === 204) return undefined as T;
  if (response.status === 401 && path === 'auth/me') return null as T;
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== 'auth/login') cache.setQueryData(['me'], null);
    throw new Error(messages[result.error?.code] ?? 'Request failed. Please retry.');
  }
  return result.data;
}
export function useMe() {
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine);
  return useQuery({
    queryKey: ['me'],
    enabled: online,
    queryFn: () => api<User | null>('auth/me'),
    staleTime: 30000,
  });
}
export function useTickets() {
  const { data: user } = useMe();
  return useQuery({
    queryKey: ['tickets', user?.userId],
    queryFn: () => api<Ticket[]>('events/tickets'),
    enabled: !!user,
  });
}
export const date = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export const time = (value: string) =>
  new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
