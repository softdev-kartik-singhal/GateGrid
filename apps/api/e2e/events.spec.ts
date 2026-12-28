import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { organiserEmail } from '../scripts/sample.js';
import { browserFixture } from './server.js';
const fixture = browserFixture();
test('mobile discovery, signup, reservation, refresh and logout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(fixture.base);
  await page.getByRole('button', { name: 'Music' }).click();
  await expect(page.locator('.card')).toHaveCount(1);
  await page.getByLabel('Search events').fill('missing');
  await expect(page.getByText(/No events found/)).toBeVisible();
  await page.getByLabel('Search events').clear();
  await page.locator('.card').click();
  await page.getByText('Sign in to register').click();
  await page.getByText(/New to GateGrid/).click();
  await page.getByLabel('Email address').fill('guest@example.test');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByText('Reserve free ticket').click();
  await expect(page.locator('code')).toBeVisible();
  const ticket = await page.locator('code').innerText();
  await page.reload();
  await expect(page.locator('code')).toHaveText(ticket);
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    390,
  );
  await page.getByText('Sign out').click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('link', { name: 'My tickets' }).click();
  await expect(page.getByText('Welcome back')).toBeVisible();
});
test('organiser publishes and sees persisted capacity', async ({ page }) => {
  await page.goto(fixture.base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Create event').click();
  await page.getByLabel('Event name').fill('Campus Expo');
  await page.getByLabel('Venue').fill('Gwalior');
  await page.getByLabel('Capacity').fill('42');
  const year = new Date().getFullYear() + 1;
  await page.getByLabel('Starts').fill(year + '-01-01T12:00');
  await page.getByLabel('Ends').fill(year + '-01-01T16:00');
  await page.getByText('Publish event').click();
  await expect(page.getByText(/42 seats left/)).toBeVisible();
  await page.getByText('Explore', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Campus Expo' })).toBeVisible();
  await page.getByLabel('Switch theme').click();
  await page.reload();
  await expect(page.locator('html')).toHaveClass('dark');
});
test('private draft, publish, verified invitation and cancellation', async ({ page, browser }) => {
  await page.goto(fixture.base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Create event').click();
  await page.getByLabel('Event name').fill('Invite Lab');
  await page.getByLabel('Venue').fill('Gwalior');
  await page.getByLabel('Capacity').fill('12');
  const year = new Date().getFullYear() + 1;
  await page.getByLabel('Starts').fill(year + '-01-02T12:00');
  await page.getByLabel('Ends').fill(year + '-01-02T14:00');
  await page.getByLabel('Visibility').selectOption('private');
  await page.getByLabel('Invited emails').fill('invite@example.test');
  await page.getByText('Save draft').click();
  const row = page.locator('article').filter({ hasText: 'Invite Lab' });
  await expect(row).toContainText('draft');
  await row.getByText('Edit event').click();
  await page.getByLabel('Capacity').fill('14');
  await page.getByText('Publish event').click();
  await expect(row).toContainText('14 seats left');
  const path = await row.getByRole('link', { name: /Invite Lab/ }).getAttribute('href');
  const guest = await browser.newPage();
  try {
    await guest.goto(fixture.base + path);
    await expect(guest.getByText(/Event unavailable/)).toBeVisible();
    await guest.goto(fixture.base + '/signup');
    await guest.getByLabel('Email address').fill('invite@example.test');
    await guest.getByLabel('Password').fill(randomUUID());
    await guest.getByText('Create account', { exact: true }).click();
    await guest.getByText('Send verification link').click();
    await expect(guest.getByRole('status')).toContainText('verification link');
    await guest.goto(fixture.mail);
    await guest.getByText('Confirm email').click();
    await expect(guest.getByRole('status')).toContainText('Email verified');
    await guest.goto(fixture.base + path);
    await guest.getByText('Reserve free ticket').click();
    await expect(guest.locator('code')).toBeVisible();
    await row.getByText('Cancel event').click();
    await row.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(row).toContainText('cancelled');
    await guest.reload();
    await expect(guest.getByText(/Event cancelled/)).toBeVisible();
  } finally {
    await guest.close();
  }
});
test('password recovery from a local test message', async ({ page }) => {
  await page.goto(fixture.base + '/signup');
  await page.getByLabel('Email address').fill('recover@example.test');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByText('Create account', { exact: true }).click();
  await page.getByText('Sign out').click();
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByText('Forgot password?').click();
  await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeVisible();
  await page.getByLabel('Email address').fill('recover@example.test');
  await page.getByText('Send reset link').click();
  await expect(page.getByRole('status')).toContainText('test mailbox');
  await page.goto(fixture.mail);
  const replacement = randomUUID();
  await page.getByLabel(/New password/).fill(replacement);
  await page.getByText('Update password').click();
  await expect(page.getByRole('status')).toContainText('Password updated');
  await page.getByText('Back to sign in').click();
  await page.getByLabel('Email address').fill('recover@example.test');
  await page.getByLabel('Password').fill(replacement);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'My tickets' })).toBeVisible();
});

test('a downloaded ticket and a simulated camera use the same opaque ID as manual entry', async ({
  page,
  browser,
}) => {
  const attendee = await browser.newPage({ viewport: { width: 390, height: 850 } });
  try {
    await attendee.goto(fixture.base + '/signup');
    await attendee.getByLabel('Email address').fill('qr@example.test');
    await attendee.getByLabel('Password').fill(randomUUID());
    await attendee.getByRole('button', { name: 'Create account' }).click();
    await expect(attendee.getByRole('heading', { name: 'My tickets' })).toBeVisible();
    await attendee.getByRole('link', { name: 'Explore', exact: true }).click();
    await attendee.getByRole('link', { name: /Gwalior Tech Summit/ }).click();
    await attendee.getByRole('button', { name: 'Reserve free ticket' }).click();
    await expect(attendee.locator('.stub canvas')).toBeVisible();
    const ticket = await attendee.locator('code').innerText();
    await attendee.getByText('Send verification link').click();
    await expect(attendee.getByRole('status')).toContainText('verification link');
    await attendee.goto(fixture.mail);
    await attendee.getByText('Confirm email').click();
    await expect(attendee.getByRole('status')).toContainText('Email verified');
    await attendee.goto(fixture.base + '/tickets');
    await expect(attendee.locator('.stub canvas')).toBeVisible();
    if (process.env.GATEGRID_PREVIEWS)
      await attendee.screenshot({ path: '.local/mobile-pass.png', fullPage: true });
    const qr = await attendee.evaluate<string>(
      "document.querySelector('.stub canvas').toDataURL()",
    );
    const download = attendee.waitForEvent('download');
    await attendee.getByRole('button', { name: 'Download PDF' }).click();
    const { readFile } = await import('node:fs/promises');
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.load(await readFile(await (await download).path()));
    expect(pdf.getPageCount()).toBe(1);
    expect(
      await attendee.evaluate<number>('document.documentElement.scrollWidth'),
    ).toBeLessThanOrEqual(390);
    await page.goto(fixture.base + '/login');
    await page.getByLabel('Email address').fill(organiserEmail);
    await page.getByLabel('Password').fill(fixture.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const row = page.locator('article').filter({ hasText: 'Gwalior Tech Summit' });
    await row.getByText(/Gates & volunteers/).click();
    await row.getByLabel('Gate name').fill('East gate');
    await row.getByRole('button', { name: 'Add gate' }).click();
    await expect(row.getByText('East gate', { exact: true }).first()).toBeVisible();
    await row.getByLabel('Volunteer email').fill('qr@example.test');
    await row.getByLabel('Assigned gate').selectOption({ label: 'East gate' });
    await row.getByRole('button', { name: 'Assign volunteer' }).click();
    await expect(row.getByText('qr@example.test')).toBeVisible();
    await attendee.getByRole('link', { name: 'Scanner' }).click();
    await expect(
      attendee.getByRole('combobox', { name: 'Entry gate' }).locator('option'),
    ).toHaveText(['East gate']);
    await attendee.context().setOffline(true);
    await expect(attendee.getByRole('button', { name: 'Start camera' })).toBeDisabled();
    await attendee.context().setOffline(false);
    await expect(attendee.getByRole('button', { name: 'Start camera' })).toBeEnabled();
    if (process.env.GATEGRID_PREVIEWS)
      await attendee.screenshot({ path: '.local/mobile-scanner.png', fullPage: true });
    await row.getByLabel('New gate for qr@example.test').selectOption('main');
    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Reassign', exact: true }).click();
    await row.getByText('Access history', { exact: true }).click();
    await expect(row.getByText('Reassigned from East gate to Main entrance')).toBeVisible();
    await attendee.reload();
    await expect(
      attendee.getByRole('combobox', { name: 'Entry gate' }).locator('option'),
    ).toHaveText(['Main entrance']);
    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Remove access' }).click();
    await expect(row.getByText('Removed from Main entrance')).toBeVisible();
    await expect(row.getByText('qr@example.test')).toHaveCount(0);
    await attendee.reload();
    await expect(attendee.getByText('No assigned events')).toBeVisible();
    await row.getByRole('link', { name: 'Open scanner' }).click();
    await expect(page.getByRole('combobox', { name: 'Entry gate' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Entry gate' }).selectOption({ label: 'East gate' });
    // Replace the media source only. The app still decodes the QR pixels and calls the real API.
    await page.evaluate(`(async()=>{
 const image=new Image();image.src=${JSON.stringify(qr)}; await image.decode()
 navigator.mediaDevices.getUserMedia=async()=>{
 const canvas=document.createElement('canvas');canvas.width=canvas.height=492
 const stream=canvas.captureStream(10)
 const interval=setInterval(()=>{if(!stream.active)clearInterval(interval);else canvas.getContext('2d').drawImage(image,0,0,492,492)},80)
 return stream
 }
 })()`);
    let attempts = 0;
    let initial = '';
    await page.route('**/scans', async (route) => {
      const body = route.request().postDataJSON();
      attempts++;
      if (attempts === 1) {
        initial = body.scanId;
        await route.fetch();
        await route.abort();
      } else await route.continue();
    });
    await page.getByRole('button', { name: 'Start camera' }).click();
    await expect(page.getByRole('button', { name: 'Retry same scan' })).toBeVisible({
      timeout: 10000,
    });
    await page.getByRole('button', { name: 'Retry same scan' }).click();
    await expect(page.getByText('Admission confirmed')).toBeVisible();
    const { Scan } = await import('../src/features/scans/models.js');
    const stored = await Scan.findOne({ scanId: initial }).orFail();
    expect(stored.ticketId === ticket).toBe(true);
    expect(stored.gateId).not.toBe('main');
    expect(attempts).toBe(2);
    await page.getByRole('button', { name: 'Next ticket' }).click();
    await page.evaluate(
      "navigator.mediaDevices.getUserMedia=async()=>{throw new Error('No camera')}",
    );
    await page.getByRole('button', { name: 'Start camera' }).click();
    await expect(page.getByText(/Camera unavailable/)).toBeVisible();
    await page.getByLabel('Manual ticket ID').fill(ticket);
    await page.getByRole('button', { name: 'Check ticket' }).click();
    await expect(page.getByText('Already checked in')).toBeVisible();
    expect(await Scan.countDocuments({ ticketId: ticket })).toBe(2);
  } finally {
    await attendee.close();
  }
});

test('offline scanner survives reload, rolls back failed persistence and blocks repeats and expiry', async ({
  page,
}) => {
  test.setTimeout(60000);
  const { Event } = await import('../src/features/events/models.js');
  const { Ticket } = await import('../src/features/registrations/models.js');
  const event = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const ticket = await Ticket.findOne({ event: event._id, status: 'active' }).orFail();
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(fixture.base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const row = page.locator('article').filter({ hasText: event.name });
  await row.getByText(/Gates & volunteers/).click();
  await row.getByText('Enable provisional entry').click();
  await expect(row.getByText('Require online entry')).toBeVisible();
  await row.getByText('Open scanner').click();
  await page.getByText('Prepare offline scanner').click();
  await expect(page.getByText(/Roster valid until/)).toBeVisible({ timeout: 18000 });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText('Offline · Provisional only')).toBeVisible();
  const submit = async (id: string) => {
    await page.getByLabel('Manual ticket ID').fill(id);
    await page.getByText('Check ticket', { exact: true }).click();
  };
  await submit(randomUUID());
  await expect(page.getByText('Ticket absent from roster')).toBeVisible();
  await page.getByText('Next ticket').click();
  await page.evaluate(`const original=IDBObjectStore.prototype.add;
 IDBObjectStore.prototype.add=function(...args){
 if(this.name==='outbox'){this.transaction.abort();throw new DOMException('Full','QuotaExceededError')}
 return original.apply(this,args);
 }`);
  await submit(ticket.ticketId);
  await expect(page.getByText('Could not save scan')).toBeVisible();
  const counts = () =>
    page.evaluate<number[]>(`new Promise(resolve=>{
 const request=indexedDB.open('gategrid');
 request.onsuccess=()=>{
 const names=['used','observations','outbox'];
 const tx=request.result.transaction(names);
 const queries=names.map(n=>tx.objectStore(n).count());
 tx.oncomplete=()=>{request.result.close();resolve(queries.map(q=>q.result))};
 }})`);
  expect(await counts()).toEqual([0, 0, 0]);
  await page.reload();
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.getByLabel('Manual ticket ID').fill(ticket.ticketId);
  await submit(ticket.ticketId.toUpperCase());
  await expect(page.getByText('Provisional entry', { exact: true })).toBeVisible();
  await expect(page.getByText(/1 pending sync/)).toBeVisible();
  await second.getByText('Check ticket', { exact: true }).click();
  await expect(second.getByText('Already scanned on this device')).toBeVisible();
  await second.close();
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    390,
  );
  expect(
    await page.evaluate<boolean>(
      `(async()=>{for(const key of await caches.keys()){const cache=await caches.open(key); if((await cache.keys()).some(req=>new URL(req.url).pathname.startsWith('/api/')))return false}return true})()`,
    ),
  ).toBe(true);
  expect(await counts()).toEqual([1, 1, 1]);
  await page.reload();
  await expect(page.getByText('Offline · Provisional only')).toBeVisible();
  await submit(ticket.ticketId);
  await expect(page.getByText('Already scanned on this device')).toBeVisible();
  await page.getByText('Next ticket').click();
  await page.clock.setFixedTime(new Date(Date.now() + 16 * 60000));
  await expect(page.getByText(/Roster expired/)).toBeVisible();
  await expect(page.getByText('Start camera')).toBeDisabled();
  await page.evaluate(`new Promise(resolve=>{
    const req=indexedDB.open('gategrid');
    req.onsuccess=()=>{const tx=req.result.transaction('roster','readwrite');tx.objectStore('roster').clear();tx.oncomplete=()=>{req.result.close();resolve(true)}}})`);
  await page.reload();
  await expect(page.getByText(/No prepared roster/)).toBeVisible();
  await expect(page.getByLabel('Manual ticket ID')).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByText('Online validation required')).toBeVisible();
  await submit(ticket.ticketId);
  await expect(page.getByText('Already scanned on this device')).toBeVisible();
  await expect(page.getByText(/0 pending sync/)).toBeVisible();
  await expect(page.getByText(/Last sync .*Confirmed/)).toBeVisible();
  expect(await counts()).toEqual([1, 1, 0]);
  expect((await Ticket.findById(ticket._id).orFail()).status).toBe('checked_in');
});

test('keyboard skip navigation and narrow screen layout', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(fixture.base);
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    360,
  );
});

test('first visit tour supports keyboard, back, completion and replay on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(fixture.base);
  await expect(page.locator('.card').first()).toBeVisible();
  await page.getByRole('button', { name: 'Start tour' }).click();
  const title = page.locator('.driver-popover-title');
  await expect(title).toHaveText('Explore events');
  await page.locator('.driver-popover-next-btn').click();
  await expect(title).toHaveText('Find an event');
  await page.locator('.driver-popover-prev-btn').click();
  await expect(title).toHaveText('Explore events');
  for (const text of [
    'Find an event',
    'Choose a category',
    'Reserve your place',
    'Create your account',
    'My tickets',
    'You’re ready',
  ]) {
    await page.locator('.driver-popover-next-btn').click();
    await expect(title).toHaveText(text);
    await expect(page.locator('.driver-popover')).toBeInViewport({ ratio: 0.98 });
  }
  await page.locator('.driver-popover-next-btn').click();
  await expect(title).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Take tour' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start tour' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Take tour' }).click();
  await expect(title).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(title).toHaveCount(0);
});
