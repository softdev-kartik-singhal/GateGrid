import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { browserFixture } from './server.js';
import { User } from '../src/features/auth/models.js';
import { Event } from '../src/features/events/models.js';
import { hashPassword } from '../src/features/auth/service.js';
import { changeAdmin } from '../src/features/admin/service.js';

const fixture = browserFixture();
test('an attendee submits a report and an independent administrator reviews it', async ({
  page,
  browser,
}) => {
  const event = await Event.findOne({ name: 'Gwalior Tech Summit' }).orFail();
  const password = randomUUID();
  const reviewer = await User.create({
    email: 'review@example.test',
    verified: true,
    passwordHash: await hashPassword(password),
  });
  await changeAdmin(['grant', String(reviewer._id)]);
  await page.goto(fixture.base + '/signup');
  await page.getByLabel('Email address').fill('reporter@example.test');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'My tickets' })).toBeVisible();
  await page.goto(fixture.base + '/events/' + event._id);
  await page.getByText('Report event', { exact: true }).click();
  await page.getByLabel('Report category').selectOption('misleading');
  await page.getByLabel('Report details').fill('Please check this event venue.');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText(/Report submitted/)).toBeVisible();
  const admin = await browser.newPage({ viewport: { width: 390, height: 850 } });
  try {
    await admin.goto(fixture.base + '/admin');
    await admin.getByLabel('Email address').fill(reviewer.email);
    await admin.getByLabel('Password').fill(password);
    await admin.getByRole('button', { name: 'Sign in' }).click();
    await expect(admin.getByText('Please check this event venue.')).toBeVisible();
    await admin.getByLabel('Review decision').selectOption('cancel');
    await admin.getByLabel('Decision reason').fill('Venue unavailable.');
    admin.once('dialog', (d) => d.dismiss());
    await admin.getByText('Record decision').click();
    await expect(admin.getByText('Please check this event venue.')).toBeVisible();
    await admin.getByLabel('Review decision').selectOption('dismiss');
    await admin.getByText('Record decision').click();
    await expect(admin.getByText(/No pending reports/)).toBeVisible();
    await admin.getByText('Review history').click();
    await expect(admin.getByText('Report dismissed')).toBeVisible();
    expect((await Event.findById(event._id).orFail()).state).toBe('published');
  } finally {
    await admin.close();
  }
});
