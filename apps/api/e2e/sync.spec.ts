import { test, expect } from '@playwright/test';
import { organiserEmail } from '../scripts/sample.js';
import { browserFixture } from './server.js';
const fixture = browserFixture();
test('two profiles reconnect in reverse order and review the duplicate after a lost reply', async ({
  page,
  browser,
}) => {
  const { Event } = await import('../src/features/events/models.js');
  const { Ticket } = await import('../src/features/registrations/models.js');
  const { Scan } = await import('../src/features/scans/models.js');
  const event = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const ticket = await Ticket.findOne({ event: event._id, status: 'active' }).orFail();
  const second = await browser.newPage();
  try {
    const row = page.locator('article').filter({ hasText: event.name });
    for (const device of [page, second]) {
      await device.goto(fixture.base + '/login');
      await device.getByLabel('Email address').fill(organiserEmail);
      await device.getByLabel('Password').fill(fixture.password);
      await device.getByRole('button', { name: 'Sign in' }).click();
      const card = device.locator('article').filter({ hasText: event.name });
      await card.getByText(/Gates & volunteers/).click();
      if (device === page) {
        await expect(card.getByText(/Enable provisional entry|Require online entry/)).toBeVisible();
        if (await card.getByText('Enable provisional entry').isVisible())
          await card.getByText('Enable provisional entry').click();
        await expect(card.getByText('Require online entry')).toBeVisible();
      }
      await card.getByText('Open scanner').click();
      await device.getByText('Prepare offline scanner').click();
      await expect(device.getByText(/Roster valid until/)).toBeVisible({ timeout: 18000 });
      await device.context().setOffline(true);
      await expect(device.getByText('Offline · Provisional only')).toBeVisible();
      await device.getByLabel('Manual ticket ID').fill(ticket.ticketId);
      await device.getByText('Check ticket', { exact: true }).click();
      await expect(device.getByText('Provisional entry', { exact: true })).toBeVisible();
      await expect(device.getByText('1 pending sync')).toBeVisible();
    }
    const ids: string[] = [];
    await second.route('**/sync', async (route) => {
      ids.push(route.request().postDataJSON().scans[0].scanId);
      if (ids.length === 1) {
        await route.fetch();
        await route.abort();
      } else await route.continue();
    });
    await second.context().setOffline(false);
    await expect(second.getByText(/Last sync .*Confirmed/)).toBeVisible({ timeout: 15000 });
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(1);
    // A refused item must survive reload until the operator can retry it.
    let refuse = true;
    let attempts = 0;
    await page.route('**/sync', async (route) => {
      attempts++;
      const scanId = route.request().postDataJSON().scans[0].scanId;
      if (refuse)
        await route.fulfill({ json: { data: [{ scanId, error: 'SCANNER_NOT_ASSIGNED' }] } });
      else await route.continue();
    });
    await page.context().setOffline(false);
    await expect(page.getByText(/Some scans need attention/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Some scans need attention/)).toBeVisible();
    expect(attempts).toBeGreaterThanOrEqual(2);
    await expect(page.getByText('1 pending sync')).toBeVisible();
    refuse = false;
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText(/Last sync .*Conflict · duplicate/)).toBeVisible();
    const saved = await Scan.find({ ticketId: ticket.ticketId }).lean();
    expect(saved).toHaveLength(2);
    expect(saved.find((s) => s.decision === 'accepted')?.scanId).toBe(ids[0]);
    expect(saved.find((s) => s.decision === 'duplicate')?.canonical).toBe(ids[0]);
    await page.goto(fixture.base + '/organise');
    await row.getByText(/Conflict review/).click();
    await expect(row.getByText(/1 conflicts · 1 open/)).toBeVisible();
    await row.getByText('Mark reviewed').click();
    await expect(row.getByText(/1 conflicts · 0 open/)).toBeVisible();
    await expect(row.getByText(/Reviewed /)).toBeVisible();
  } finally {
    await second.close();
  }
});
