import { test, expect } from '@playwright/test';
import { organiserEmail } from '../scripts/sample.js';
import { browserFixture } from './server.js';
import { Event } from '../src/features/events/models.js';
import { Ticket } from '../src/features/registrations/models.js';
const fixture = browserFixture();
test('live owner dashboard refreshes after a scan, disconnect and reconnect', async ({
  page,
  browser,
}) => {
  const event = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const tickets = await Ticket.find({ event: event._id });
  const scanner = await browser.newPage();
  try {
    for (const device of [page, scanner]) {
      await device.goto(fixture.base + '/login');
      await device.getByLabel('Email address').fill(organiserEmail);
      await device.getByLabel('Password').fill(fixture.password);
      await device.getByRole('button', { name: 'Sign in' }).click();
      const card = device.locator('article').filter({ hasText: event.name });
      if (device === page) {
        await card.getByText(/Live dashboard/).click();
        await expect(page.getByText('Live updates')).toBeVisible();
      } else {
        await card.getByText(/Gates & volunteers/).click();
        await card.getByText('Open scanner').click();
      }
    }
    const scan = async (index: number) => {
      await scanner.getByLabel('Manual ticket ID').fill(tickets[index]!.ticketId);
      await scanner.getByText('Check ticket', { exact: true }).click();
      await expect(scanner.getByText('Admission confirmed')).toBeVisible();
      await scanner.getByText('Next ticket').click();
    };
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByText('0 pending', { exact: true })).toBeVisible();
    await scan(0);
    await expect(page.getByText('1 confirmed', { exact: true })).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.getByText(/Live feed unavailable/)).toBeVisible();
    await scan(1);
    await page.context().setOffline(false);
    await expect(page.getByText('Live updates')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('2 confirmed', { exact: true })).toBeVisible();
    await scanner.close();
    await expect(page.getByText('Queue unknown')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByText('Export CSV').click();
    expect((await download).suggestedFilename()).toBe('gategrid-' + event._id + '.csv');
    if (process.env.GATEGRID_PREVIEWS)
      await page.screenshot({ path: '.local/analytics.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 840 });
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
      390,
    );
  } finally {
    await scanner.close();
  }
});

test('live subscriptions reject unauthenticated, cross-origin and unassigned clients', async () => {
  const { io } = await import('socket.io-client');
  const { User } = await import('../src/features/auth/models.js');
  const { startSession } = await import('../src/features/auth/service.js');
  const { sessionName } = await import('../src/features/auth/routes.js');
  const event = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const guest = await User.findOne({ role: 'attendee' }).orFail();
  const cookie = async (user: typeof guest._id) => sessionName + '=' + (await startSession(user));
  const attempt = async (origin: string, credential: string, gate?: string) => {
    const socket = io(fixture.base, {
      forceNew: true,
      reconnection: false,
      transports: ['websocket'],
      extraHeaders: { Origin: origin, Cookie: credential },
      auth: { event: String(event._id), gate },
    });
    try {
      return await new Promise<string>((resolve) => {
        socket.once('connect', () => resolve('connected'));
        socket.once('connect_error', () => resolve('refused'));
      });
    } finally {
      socket.disconnect();
    }
  };
  const owner = await cookie(event.owner);
  const attendee = await cookie(guest._id);
  expect(await attempt(fixture.base, owner)).toBe('connected');
  expect(await attempt('https://another.example', owner)).toBe('refused');
  expect(await attempt(fixture.base, '')).toBe('refused');
  expect(await attempt(fixture.base, attendee)).toBe('refused');
  expect(await attempt(fixture.base, attendee, 'main')).toBe('refused');
});

test('upgrades a previous offline queue without dropping pending observations', async ({
  page,
}) => {
  await page.goto(fixture.base + '/api/v1/health/live');
  // Dexie maps version 2 to native IndexedDB version 20.
  await page.evaluate(`new Promise((resolve,reject)=>{
 const request=indexedDB.open('gategrid',20);
 request.onupgradeneeded=()=>{
 const db=request.result;
 db.createObjectStore('roster',{keyPath:'id'});
 db.createObjectStore('eligible',{keyPath:'hash'});
 db.createObjectStore('used',{keyPath:['eventId','ticketId']});
 const observations=db.createObjectStore('observations',{keyPath:'scanId'});
 const outbox=db.createObjectStore('outbox',{keyPath:'scanId'});
 outbox.createIndex('operator','operator');
 db.createObjectStore('acknowledgements',{keyPath:'scanId'}).createIndex('[operator+at]',['operator','at']);
 for(const eventId of ['first','second']){
 const row={scanId:'saved-'+eventId,operator:'previous'};
 observations.add({...row,eventId});
 outbox.add(row);
 }
 };
 request.onsuccess=()=>{request.result.close(); resolve(true)};
 request.onerror=()=>reject(request.error);
 })`);
  await page.goto(fixture.base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('My events', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(`new Promise(resolve=>{
 const request=indexedDB.open('gategrid');
 request.onsuccess=()=>{
 const db=request.result;
 if(db.version<30){db.close();resolve(null);return}
 const tx=db.transaction(['outbox','observations']);
 const queued=tx.objectStore('outbox');
 const ids=queued.index('[operator+eventId]').getAllKeys(['previous','first']);
 const count=queued.count();
 const total=tx.objectStore('observations').count();
 tx.oncomplete=()=>{db.close();resolve([ids.result,count.result,total.result])};
 };
 })`),
    )
    .toEqual([['saved-first'], 2, 2]);
});
