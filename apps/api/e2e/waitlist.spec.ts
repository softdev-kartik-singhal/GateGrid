import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { browserFixture } from './server.js';
import { organiserEmail } from '../scripts/sample.js';
import { Event } from '../src/features/events/models.js';
const fixture = browserFixture();
test('an attendee joins a sold-out event and receives a ticket when capacity grows', async ({
  page,
  browser,
}) => {
  const event = await Event.findOneAndUpdate(
    { name: 'Gwalior Tech Summit' },
    { $set: { capacity: 2, remaining: 0 } },
  ).orFail();
  await page.goto(fixture.base + '/signup');
  await page.getByLabel('Email address').fill('queue@example.test');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByText('Create account', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My tickets' })).toBeVisible();
  await page.goto(fixture.base + '/events/' + event._id);
  await page.getByText('Join waitlist', { exact: true }).click();
  await expect(page.getByText('Waitlist position #1')).toBeVisible();
  await page.goto(fixture.base + '/tickets');
  await expect(page.getByText('Waitlist position #1')).toBeVisible();
  const owner = await browser.newPage();
  try {
    await owner.goto(fixture.base + '/login');
    await owner.getByLabel('Email address').fill(organiserEmail);
    await owner.getByLabel('Password').fill(fixture.password);
    await owner.getByRole('button', { name: 'Sign in' }).click();
    const card = owner.locator('article').filter({ hasText: event.name });
    await expect(card).toContainText('1 waiting');
    await card.getByText('Edit event').click();
    await owner.getByLabel('Capacity').fill('3');
    await owner.getByText('Save changes').click();
    await expect(card).toContainText('3 registered');
    await page.reload();
    await expect(page.locator('.stub canvas')).toBeVisible();
    await expect(page.getByText(/Waitlist position/)).toHaveCount(0);
    await expect(page.getByText(/You moved off the waitlist/)).toBeVisible();
    await page.getByRole('button', { name: 'Mark as read' }).click();
    await expect(page.getByText(/You moved off the waitlist/)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.stub canvas')).toBeVisible();
    await expect(page.getByText(/You moved off the waitlist/)).toHaveCount(0);
  } finally {
    await owner.close();
  }
});
