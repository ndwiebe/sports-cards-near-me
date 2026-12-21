import { test, expect } from '@playwright/test';
import shows from '../../src/data/shows.json' with { type: 'json' };
import { PROVINCES } from '../../src/lib/types';
import type { ProvinceCode } from '../../src/lib/types';

const hubs = [...new Set(shows.map((s) => s.province as ProvinceCode))].map((code) => `/shows/${PROVINCES[code].slug}/`);

for (const path of ['/shows/', '/shows/ontario/']) {
  test(`${path} offers a calendar subscription that resolves`, async ({ page, request }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(path);
    const box = page.locator('[data-subscribe-calendar]');
    await expect(box.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2F/);
    const webcal = await box.getByRole('link', { name: 'Apple Calendar or Outlook' }).getAttribute('href');
    expect(webcal).toBe(`webcal://sportscardsnearme.ca${path}calendar.ics`);
    await box.locator('summary').click();
    await expect(box.locator('code')).toHaveText(`https://sportscardsnearme.ca${path}calendar.ics`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const feed = await request.get(`${path}calendar.ics`);
    expect(feed.status()).toBe(200);
    expect(feed.headers()['content-type']).toContain('text/calendar');
    const body = await feed.text();
    expect(body.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(body).toContain('BEGIN:VEVENT');
  });
}

test('every province show page has a feed', async ({ request }) => {
  for (const hub of hubs) expect((await request.get(`${hub}calendar.ics`)).status(), hub).toBe(200);
});
