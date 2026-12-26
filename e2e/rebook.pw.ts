import type { Page } from '@playwright/test';
import { button, day, expect, limit, test, times } from './flow';
import { calendar, dogs, pair, price, requestStay, send } from './customer-flow';
import { readState } from './admin-flow';

const key = 'omaha-dog-den:saved-dogs:v2';
const legacy = 'omaha-dog-den:saved-details:v1';
const handoff = 'omaha-dog-den:booking-return:v1';
const storage = (page: Page) => page.evaluate(() => ({
  local: { ...localStorage }, session: { ...sessionStorage },
}));
const saved = (page: Page) => page.locator('.booking-saved-details summary');

async function savePair(page: Page) {
  await pair(page, 'day');
  await saved(page).press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(button(page, 'Forget Saved Details')).toBeVisible();
}

test('Receipt opt-in and return use only two weights and crate answers, with a fresh check and explicit send', async ({ page }) => {
  await pair(page, 'day');
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  expect(await storage(page)).toEqual({ local: {}, session: {} });
  const today = Math.floor(Date.now() / 86400000);
  await button(page, 'Save for Next Time').press('Enter');
  const record = await storage(page);
  expect(record.session).toEqual({});
  expect(Object.keys(record.local)).toEqual([key]);
  const expiresDay = JSON.parse(record.local[key]).expiresDay;
  expect(expiresDay).toBeGreaterThanOrEqual(today + 30);
  expect(expiresDay).toBeLessThanOrEqual(Math.floor(Date.now() / 86400000) + 30);
  expect(JSON.parse(record.local[key])).toEqual({
    dogs: [{ pounds: 14, crate: true }, { pounds: 9, crate: false }], expiresDay,
  });
  await button(page, 'Request Another Booking').press('Enter');
  await expect(page.getByLabel('First Day', { exact: true })).toHaveValue('');
  await calendar(page);
  await expect(page.locator('.booking-paws svg')).toHaveCount(1);
  await button(page, 'Book Again').press('Enter');
  await expect(page.locator('.booking-paws svg')).toHaveCount(2);
  await expect(page.getByLabel('Drop-Off Time')).toHaveValue('');
  await expect(page.getByLabel('Pickup Time')).toHaveValue('');
  await day(page, 22).press('Enter');
  await times(page);
  await expect(price(page)).toContainText('$40.00');
  await limit(page, '2035-05-22', 1);
  await button(page, 'Continue').press('Enter');
  await expect(page.locator('#booking-request-title')).toHaveCount(0);
  await expect(button(page, 'Continue')).toBeDisabled();
  await button(page, 'Clear Dates').press('Enter');
  await day(page, 23).press('Enter');
  await button(page, 'Continue').press('Enter');
  await expect(dogs(page)).toHaveCount(2);
  await expect(page.locator('[name=email]')).toHaveValue('');
  await expect(page.locator('[name=customerPhone]')).toHaveValue('');
  for (const i of [0, 1]) {
    const dog = dogs(page).nth(i);
    await expect(dog.getByLabel('Dog Name')).toHaveValue('');
    await expect(dog.getByRole('spinbutton')).toHaveValue(i ? '9' : '14');
    await expect(dog.getByRole('radio', { name: i ? 'No' : 'Yes' })).toBeChecked();
    await dog.getByLabel('Dog Name').fill(i ? 'Finn' : 'Scout');
  }
  await page.locator('[name=email]').fill('guest@example.invalid');
  await dogs(page).first().getByRole('spinbutton').fill('15');
  expect((await readState(page)).mail).toHaveLength(1);
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  const state = await readState(page);
  expect(state.queue).toHaveLength(2);
  expect(state.mail).toHaveLength(2);
  expect(state.writes).toEqual([]);
  expect(state.mail[1].text).toContain('Scout · 15 lb');
  expect(await storage(page)).toEqual(record);
});

test('Clear earlier records, preserve unrelated keys and honor forget across tabs', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(({ legacy, handoff }) => {
    localStorage.setItem(legacy, JSON.stringify({ email: 'old@example.invalid' }));
    sessionStorage.setItem(handoff, JSON.stringify({ first: '2035-05-23' }));
    localStorage.setItem('unrelated', 'keep');
  }, { legacy, handoff });
  await savePair(page);
  const before = await storage(page);
  expect(before.session).toEqual({});
  expect(Object.keys(before.local).sort()).toEqual([key, 'unrelated']);
  const tab = await context.newPage();
  await limit(tab, '2035-05-15', 1);
  await calendar(tab);
  await button(tab, 'Book Again').press('Enter');
  await button(tab, 'Forget Saved Details').press('Enter');
  await expect(page.getByText('Choose Book Again when you return.')).toHaveCount(0);
  await expect(button(page, 'Save for Next Time')).toBeVisible();
  await expect(button(tab, 'Book Again')).toHaveCount(0);
  await expect(tab.locator('.booking-paws svg')).toHaveCount(1);
  await expect(page.locator('[name=dogName]')).toHaveValue('Maple');
  expect(await storage(tab)).toEqual({ local: { unrelated: 'keep' }, session: {} });

  await expect(tab.locator('#rebook-status')).toContainText('removed');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(button(tab, 'Book Again')).toBeVisible();
  await expect(tab.locator('#rebook-status')).not.toContainText('removed');
  await day(tab, 15).press('Enter');
  await button(tab, 'Book Again').press('Enter');
  await expect(tab.locator('#rebook-status')).toContainText('exceeds the current limit');
  await button(tab, 'Clear Dates').press('Enter');
  await expect(tab.locator('#rebook-status')).not.toContainText('exceeds the current limit');

  // Pause a check for two dogs. The reply legitimately only has one spot,
  // so the new one-dog selection should still be allowed to continue.
  await button(tab, 'Book Again').press('Enter');
  await expect(tab.locator('.booking-paws svg')).toHaveCount(2);
  await day(tab, 22).press('Enter');
  await times(tab);
  await limit(tab, '2035-05-22', 1);
  const paused = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await tab.route('**/*', async route => {
    const req = route.request();
    if (req.method() === 'POST' && req.headers()['next-action'] && req.postData()?.includes('2035-05-22')) {
      paused.resolve();
      await release.promise;
    }
    await route.fallback();
  });
  await button(tab, 'Continue').press('Enter');
  try {
    await paused.promise;
    await button(page, 'Forget Saved Details').press('Enter');
    await expect(tab.locator('.booking-paws svg')).toHaveCount(1);
  } finally {
    release.resolve();
  }
  await expect(button(tab, 'Continue')).toBeEnabled();
  await expect(tab.locator('#booking-request-title')).toHaveCount(0);
  await button(tab, 'Continue').press('Enter');
  await expect(dogs(tab)).toHaveCount(1);
  await expect(tab.locator('[name=dogWeight]')).toHaveValue('');
});

test('Choose just one dog, keep typed answers, and remove expired data on the next visit', async ({ page }) => {
  await savePair(page);
  await requestStay(page, 'day');
  await page.locator('[name=dogName]').fill('Piper');
  await saved(page).press('Enter');
  const choices = page.locator('.booking-saved-dogs input');
  await choices.first().uncheck();
  await choices.last().check();
  await button(page, 'Use Saved Details').press('Enter');
  await expect(page.locator('[name=dogName]')).toHaveValue('Piper');
  await expect(page.locator('[name=dogWeight]')).toHaveValue('9');
  await expect(page.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
  await button(page, 'Replace Saved Settings').press('Enter');
  expect(JSON.parse((await storage(page)).local[key]).dogs).toEqual([{ pounds: 9, crate: false }]);
  await page.evaluate(key => {
    const current = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...current, expiresDay: 1 }));
  }, key);
  await page.reload();
  await expect.poll(async () => (await storage(page)).local).toEqual({});
  await expect(button(page, 'Book Again')).toHaveCount(0);
});

test('Storage denial leaves the booking editable and Rover opens without a persisted draft', async ({ page }) => {
  await page.addInitScript(() => {
    for (const store of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, store, { get() { throw new DOMException('Blocked', 'SecurityError'); } });
    }
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
    window.open = (url, target, features) => {
      document.body.dataset.handoff = JSON.stringify([url, target, features]);
      return null;
    };
  });
  await pair(page, 'day');
  await saved(page).press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(page.getByText(/couldn’t save these settings/)).toBeVisible();
  await expect(send(page)).toBeEnabled();
  await page.getByRole('radio', { name: 'Message on Rover' }).press('Space');
  await button(page, 'Copy Details and Open Rover').press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-handoff', /rover\.com.*_blank.*noopener,noreferrer/);
  await expect(page.getByRole('link', { name: 'Open Rover' })).toBeVisible();
  await page.getByRole('radio', { name: 'Text Us' }).press('Space');
  await expect(page.locator('[name=dogName]')).toHaveValue('Maple');
  expect((await readState(page)).queue).toEqual([]);
});
