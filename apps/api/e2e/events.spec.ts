import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { readEnv } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { seedSample, organiserEmail, seedCalendar } from '../scripts/sample.js';
import { unusedPort } from '../scripts/replica.js';

const db = 'gategrid_test_' + randomUUID().replaceAll('-', '');
const password = randomUUID();
const server = createServer();
let base: string;
let mail = '';

test.beforeAll(async () => {
  const port = await unusedPort();
  base = 'http://127.0.0.1:' + port;
  await connectDatabase(
    'mongodb://127.0.0.1:27018/' + db + '?replicaSet=rs0&directConnection=true',
  );
  await seedSample(password);
  await seedCalendar();
  server.on(
    'request',
    createApp(readEnv({ NODE_ENV: 'test', APP_ORIGIN: base }), undefined, async (_email, url) => {
      mail = url;
    }),
  );
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
});
test.afterAll(async () => {
  server.close();
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
test('mobile discovery, signup, reservation, refresh and logout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(base);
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
  await page.goto(base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(password);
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
  await page.goto(base + '/login');
  await page.getByLabel('Email address').fill(organiserEmail);
  await page.getByLabel('Password').fill(password);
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
  const path = await row.getByRole('link').getAttribute('href');
  const guest = await browser.newPage();
  try {
    await guest.goto(base + path);
    await expect(guest.getByText(/Event unavailable/)).toBeVisible();
    await guest.goto(base + '/signup');
    await guest.getByLabel('Email address').fill('invite@example.test');
    await guest.getByLabel('Password').fill(randomUUID());
    await guest.getByText('Create account', { exact: true }).click();
    await guest.getByText('Send verification link').click();
    await expect(guest.getByRole('status')).toContainText('verification link');
    await guest.goto(mail);
    await guest.getByText('Confirm email').click();
    await expect(guest.getByRole('status')).toContainText('Email verified');
    await guest.goto(base + path);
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
  await page.goto(base + '/signup');
  await page.getByLabel('Email address').fill('recover@example.test');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByText('Create account', { exact: true }).click();
  await page.getByText('Sign out').click();
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Forgot password?').click();
  await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeVisible();
  await page.getByLabel('Email address').fill('recover@example.test');
  await page.getByText('Send reset link').click();
  await expect(page.getByRole('status')).toContainText('test mailbox');
  await page.goto(mail);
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
