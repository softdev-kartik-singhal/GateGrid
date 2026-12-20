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

test.beforeAll(async () => {
  const port = await unusedPort();
  base = 'http://127.0.0.1:' + port;
  await connectDatabase(
    'mongodb://127.0.0.1:27018/' + db + '?replicaSet=rs0&directConnection=true',
  );
  await seedSample(password);
  await seedCalendar();
  server.on('request', createApp(readEnv({ NODE_ENV: 'test', APP_ORIGIN: base })));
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
