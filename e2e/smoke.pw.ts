import { expect, test } from '@playwright/test';
import { expectRequestCalendar } from './request-calendar';

const origin = 'https://omahadogden.com';
test.beforeAll(async ({ request }) => {
  const revision = process.env.EXPECTED_REVISION;
  if (!revision) return;
  test.setTimeout(660_000);
  expect(revision).toMatch(/^[a-f0-9]{40}$/);
  // The release job can finish while Vercel is still assigning the domain.
  await expect.poll(async () => {
    const result = await request.get('/.well-known/booking-revision', { maxRedirects: 0, timeout: 15_000 });
    return result.ok() ? (await result.json()).revision : 'waiting for alias';
  }, { timeout: 600_000, intervals: [3000, 8000, 15_000] }).toBe(revision);
});

for (const width of [390, 1280]) {
  test('Public date selection and request step use only reads at ' + width, async ({ page, context }) => {
    const issues: string[] = [];
    page.on('pageerror', error => issues.push(error.name));
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin && ['GET', 'HEAD'].includes(req.method())) return route.continue();
      issues.push('Blocked ' + req.method() + ' request');
      return route.abort();
    });
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Request Daycare' }).press('Enter');
    const panel = page.locator('.booking-date-form');
    await expect(panel.getByRole('button', { name: /Doggy Daycare/ })).toHaveAttribute('aria-pressed', 'true');
    // Use next month for a stable, complete set of future dates.
    const today = await panel.locator('input[type=date]').first().getAttribute('min');
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const [year, month] = today!.split('-').map(Number);
    await panel.getByRole('button', { name: 'Next Month' }).press('Enter');
    const dates = panel.locator('button.calendar-open');
    const first = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
    await expect(dates.first().locator('time')).toHaveAttribute('datetime', first);
    await expect(dates).toHaveCount(new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
    await expectRequestCalendar(page);
    await dates.first().press('Enter');
    const drop = panel.locator('select[name=dropoffTime]');
    const pick = panel.locator('select[name=pickupTime]');
    const choices = 'option:enabled:not([value=""])';
    await drop.selectOption(await drop.locator(choices).first().getAttribute('value'));
    await pick.selectOption(await pick.locator(choices).last().getAttribute('value'));
    await panel.getByRole('button', { name: 'Continue' }).press('Enter');
    await expect(page.locator('#booking-request-title')).toBeFocused({ timeout: 25_000 });
    await expect(page.getByRole('button', { name: 'Send Request' }))
      .toHaveAccessibleDescription(/Pay after approval/);
    // Exercise the same-browser shortcut in this disposable context.
    const local = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    const key = 'omaha-dog-den:saved-dogs:v2';
    await page.locator('[name=dogWeight]').fill('12.5');
    for (const label of ['Age (Optional)', 'Breed (Optional)']) {
      const input = page.getByRole('textbox', { name: label, exact: true });
      await expect(input).toBeVisible();
      await expect(input).toHaveJSProperty('required', false);
    }
    await page.getByRole('radio', { name: 'No', exact: true }).press('Space');
    await page.locator('.booking-saved-details summary').press('Enter');
    expect(await local()).toEqual({ local: {}, session: {} });
    const todayUTC = Math.floor(Date.now() / 86_400_000);
    await page.getByRole('button', { name: 'Save for Next Time' }).press('Enter');
    const saved = await local();
    expect(Object.keys(saved.local)).toEqual([key]);
    expect(saved.session).toEqual({});
    const record = JSON.parse(saved.local[key]);
    expect(record).toEqual({ dogs: [{ pounds: 12.5, crate: false }], expiresDay: expect.any(Number) });
    expect(record.expiresDay).toBeGreaterThanOrEqual(todayUTC + 30);
    expect(record.expiresDay).toBeLessThanOrEqual(Math.floor(Date.now() / 86_400_000) + 30);
    await page.reload({ waitUntil: 'networkidle' });
    const again = page.getByRole('button', { name: 'Book Again', exact: true });
    await expect(again).toHaveAttribute('aria-pressed', 'false');
    await again.press('Enter');
    await expect(again).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Drop-Off Time')).toHaveValue('');
    await expect(page.getByLabel('Pickup Time')).toHaveValue('');
    await page.getByRole('button', { name: 'Forget Saved Details' }).press('Enter');
    await expect(again).toHaveCount(0);
    expect(await local()).toEqual({ local: {}, session: {} });
    expect(issues).toEqual([]);
  });
}
