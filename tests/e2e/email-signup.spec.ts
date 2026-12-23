import { test, expect } from '@playwright/test';

const url = process.env['PUBLIC_SIGNUP_URL'];
const answer = (status: number) => ({ status, headers: { 'Access-Control-Allow-Origin': '*' } });

test.describe('with the sign-up form switched on', () => {
  test.skip(!url, 'form is switched off in this build');

  for (const path of ['/', '/shows/']) {
    test(`${path} sends one sign-up and says so`, async ({ page }) => {
      const sent: unknown[] = [];
      await page.route(`${url}**`, async (route) => {
        sent.push(route.request().postDataJSON());
        await route.fulfill(answer(204));
      });
      await page.goto(path);
      const box = page.locator('[data-signup]');
      await box.getByLabel('Your email').fill('collector@example.com');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await box.getByRole('button', { name: 'Add me to the list' }).click();
      await expect(box.getByRole('status')).toContainText("You're on the list");
      await expect(box.getByLabel('Your email')).toBeHidden();
      expect(sent).toEqual([{ email: 'collector@example.com', website: '', consent: expect.stringMatching(/^\d{4}-/), page: path }]);
    });
  }

  test('a failed save is not reported as a success', async ({ page }) => {
    await page.route(`${url}**`, (route) => route.fulfill(answer(500)));
    await page.goto('/');
    const box = page.locator('[data-signup]');
    await box.getByLabel('Your email').fill('collector@example.com');
    await box.getByRole('button', { name: 'Add me to the list' }).click();
    await expect(box.getByRole('status')).toContainText("didn't save");
    await expect(box.getByLabel('Your email')).toHaveValue('collector@example.com');
  });

  test('the privacy page describes the list', async ({ page }) => {
    await page.goto('/privacy/');
    await expect(page.getByRole('heading', { name: 'Email list' })).toBeVisible();
    await expect(page.getByText('there is no email list to be added to')).toHaveCount(0);
  });
});

test('switched off, there is no form and the privacy page says there is no list', async ({ page }) => {
  test.skip(!!url, 'form is switched on in this build');
  await page.goto('/');
  await expect(page.locator('[data-signup]')).toHaveCount(0);
  await page.goto('/privacy/');
  await expect(page.getByText('there is no email list to be added to')).toBeVisible();
});
