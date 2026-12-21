import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { organiserEmail } from '../scripts/sample.js';
import { browserFixture } from './server.js';
const fixture = browserFixture();
test('exclusive scanner seals the local roster, syncs and returns the gate', async ({ page }) => {
  test.setTimeout(60000);
  const { Event } = await import('../src/features/events/models.js');
  const sample = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const event = await Event.create({
    owner: sample.owner,
    key: randomUUID(),
    name: 'Partition rehearsal',
    capacity: 10,
    remaining: 10,
    opensAt: new Date(Date.now() - 60000),
    closesAt: new Date(Date.now() + 3600000),
  });
  await page.goto(fixture.base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(fixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const card = page.locator('article').filter({ hasText: event.name });
  await card.getByText(/Gates & volunteers/).click();
  page.once('dialog', (dialog) => dialog.accept());
  await card.getByText('Enable exclusive entry').click();
  await expect(card.getByText(/Exclusive entry ·/)).toBeVisible();
  const result = await page.request.post(
    fixture.base + '/api/v1/events/' + event._id + '/registrations',
    { headers: { 'X-GateGrid': '1', 'Idempotency-Key': randomUUID() }, data: {} },
  );
  expect(result.ok()).toBe(true);
  const ticket = (await result.json()).data.ticketId;
  await card.getByText('Open scanner').click();
  await page.getByText('Check out gate', { exact: true }).click();
  await expect(page.getByText(/Roster valid until/)).toBeVisible({ timeout: 18000 });
  await page.context().setOffline(true);
  await page.reload();
  await page.getByLabel('Manual ticket ID').fill(ticket);
  await page.getByText('Check ticket', { exact: true }).click();
  await expect(page.getByText('1 pending sync')).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText('0 pending sync')).toBeVisible({ timeout: 15000 });
  await page.route(
    '**/roster/release',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByText('Release gate', { exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await page.getByText('Release gate', { exact: true }).click();
  await expect(page.getByText('Release gate', { exact: true })).toHaveCount(0);
  expect((await Event.findById(event._id).orFail()).checkouts).toHaveLength(0);
  await page.goto(fixture.base + '/tickets');
  await expect(page.getByText('Entry gate · Main entrance')).toBeVisible();
});
