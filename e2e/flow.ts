import { expect, test as base, type Page } from '@playwright/test';

export const test = base.extend<{ isolated: void }>({
  isolated: [async ({ page, request, baseURL }, use) => {
    expect(['http://127.0.0.1:3487', 'https://127.0.0.1:3488']).toContain(baseURL);
    const reset = await request.post('/_fixture', { headers: { 'x-dog-den-test': 'local' } });
    expect(reset.ok()).toBeTruthy();
    const errors: string[] = [];
    const trackErrors = (tab: Page) => tab.on('pageerror', error => errors.push(error.message));
    trackErrors(page);
    page.context().on('page', trackErrors);
    await page.context().route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      errors.push('Unexpected browser request to ' + url.origin);
      return route.abort();
    });
    await use();
    const state = await (await request.get('/_fixture')).json();
    expect(state.unexpected).toEqual([]);
    expect(errors).toEqual([]);
  }, { auto: true }],
});

export { expect };
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

export async function start(page: Page, boarding = false) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Check Daycare Dates' }).press('Enter');
  await expect(button(page, /Doggy Daycare/)).toHaveAttribute('aria-pressed', 'true');
  if (boarding) await button(page, /Overnight Boarding/).press('Enter');
  await button(page, 'Next Month').press('Enter');
  await expect(page.locator('.calendar-open').first()).toBeEnabled();
}

export const day = (page: Page, number: number) => page.locator('.calendar-day').nth(number - 1);
export async function limit(page: Page, date: string, places: number) {
  const result = await page.request.post('/_fixture', {
    params: { day: date, places }, headers: { 'x-dog-den-test': 'local' },
  });
  expect(result.ok()).toBeTruthy();
}
export async function times(page: Page) {
  await page.locator('select[name=dropoffTime]').selectOption('08:30');
  await page.locator('select[name=pickupTime]').selectOption('17:15');
}
export async function details(page: Page) {
  await day(page, 8).press('Enter');
  await times(page);
  await button(page, 'Continue').press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
}
export async function fillGuest(page: Page) {
  await page.getByRole('textbox', { name: 'Dog Name' }).fill('Maple');
  await page.getByRole('spinbutton', { name: 'Dog Weight in pounds' }).fill('14');
  await page.getByRole('radio', { name: 'Yes', exact: true }).press('Space');
  await page.locator('input[name=email]').fill('guest@example.invalid');
}
