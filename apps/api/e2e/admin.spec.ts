import { test, expect } from '@playwright/test';
import { browserFixture } from './server.js';
import { organiserEmail } from '../scripts/sample.js';
import { User } from '../src/features/auth/models.js';
import { changeAdmin } from '../src/features/admin/service.js';

const fixture = browserFixture();
test('administrator restores a protected overview and loses access on revocation', async ({
  page,
}) => {
  const user = await User.findOneAndUpdate({ email: organiserEmail }, { verified: true }).orFail();
  await changeAdmin(['grant', String(user._id)]);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto(fixture.base + '/admin');
  const login = async () => {
    await page.getByLabel('Email address').fill(organiserEmail);
    await page.getByLabel('Password').fill(fixture.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  await login();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
  await expect(page.getByText('Access granted')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Confirmed entries')).toBeVisible();
  expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
    390,
  );
  await changeAdmin(['revoke', String(user._id)]);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await login();
  await expect(page.getByText('Platform administrator access required.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await expect(page.getByText('Access granted')).toHaveCount(0);
});
