import { type Page } from '@playwright/test';
import { button, day, expect, fillGuest, start, times } from './flow';

type RecordState = {
  queue: Array<{
    id: string; first: string; last: string; status: string; visits?: string[]; ongoing?: number[];
    visitExceptions?: Record<string, { times: { dropoff: string; pickup: string } | null }>;
    confirmationEmail?: { totalCents?: number; note?: string; sentAt?: number };
    requestEmail?: { availability?: { checkedAt: number } | null };
  }>;
  change?: { visit?: { original: string; prepared?: boolean } };
  approval?: unknown;
  mail: Array<{ to: string; subject: string; text: string; html?: string; replyTo: string; calendar: boolean }>;
  writes: Array<{
    method: string; id: string; part?: string; original?: string;
    data: { status?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };
  }>;
};

export async function readState(page: Page): Promise<RecordState> {
  const response = await page.request.get('/_fixture');
  expect(response.ok()).toBeTruthy();
  return response.json();
}

export const approve = (page: Page) => button(page, 'Approve Booking & Send Confirmation');
export const decline = (page: Page) => button(page, 'Decline & Email Customer');
export const agenda = (page: Page, date: string) => page.locator('#schedule-' + date);
export const column = (page: Page, date: string) => page.locator('.boarding-date[href="#schedule-' + date + '"]');
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export async function signIn(page: Page) {
  await page.goto('/admin');
  expect(['http://127.0.0.1:3487/admin', 'https://127.0.0.1:3488/admin']).toContain(page.url());
  const key = process.env.E2E_SESSION_KEY;
  if (!key) throw Error('Local test runner required');
  await page.getByLabel('Admin Access Key').fill(key);
  await button(page, 'Sign In').press('Enter');
  await expect(page.getByRole('heading', { name: 'Care Calendar' })).toBeVisible();
}

export async function tab(page: Page, name: string) {
  const link = page.getByRole('navigation', { name: 'Admin Sections' }).getByRole('link', { name, exact: true });
  await link.press('Enter');
  await expect(link).toHaveAttribute('aria-current', 'page');
}

export async function jump(page: Page, date: string) {
  await page.getByLabel('Jump to Date').fill(date);
  await button(page, 'Go').press('Enter');
  await expect(agenda(page, date)).toBeVisible();
  await expect(column(page, date)).toContainText('Daycare Open');
}

// Use the public form to create a real pending request. Tuesdays keep the
// original visit and its Wednesday replacement in the same visible week.
export async function requestCare(page: Page, service: 'boarding' | 'weekly' | 'fixed' | 'daycare') {
  await start(page, service === 'boarding');
  const eighth = await day(page, 8).locator('time').getAttribute('datetime');
  const date = 8 + (9 - new Date(eighth!).getUTCDay()) % 7;
  if (service === 'weekly' || service === 'fixed') await button(page, 'Repeat Weekly').press('Enter');
  await day(page, date).press('Enter');
  if (service === 'weekly') await page.getByRole('checkbox', { name: 'Never Ends' }).press('Space');
  if (service === 'boarding') await day(page, date + 2).press('Enter');
  await times(page);
  await button(page, 'Continue').press('Enter');
  await page.getByRole('radio', { name: 'Request by Email', exact: true }).press('Space');
  await fillGuest(page);
  await button(page, 'Send Request').press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect.poll(async () => (await readState(page)).mail.length).toBe(1);
  const { queue, mail, writes } = await readState(page);
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', first: addDays(eighth!, date - 8) });
  expect(mail[0].to).toBe('owner@example.invalid');
  expect(writes).toEqual([]);
  return queue[0];
}

export async function pending(page: Page, service: Parameters<typeof requestCare>[1]) {
  const booking = await requestCare(page, service);
  await signIn(page);
  await tab(page, 'Bookings');
  await expect(page.getByRole('heading', { name: /Maple/ })).toBeVisible();
  await expect(approve(page)).toBeEnabled();
  await expect(decline(page)).toBeEnabled();
  return booking;
}

export async function offerTwo(page: Page) {
  const { first, visits } = await pending(page, 'fixed');
  const second = visits![1];
  await page.getByRole('link', { name: 'Review Visits in Care Calendar' }).press('Enter');
  for (const date of [first, second]) {
    await page.getByLabel('Decision for ' + date).selectOption('suggest');
    await page.getByLabel('Alternate for ' + date).fill(addDays(date, 1));
  }
  await button(page, 'Send Decisions').press('Enter');
  await expect(page.locator('#visit-review')).toContainText('Saved decisions');
  const { mail } = await readState(page);
  const email = mail[1];
  expect(email.replyTo).toBe('alex@omahadogden.com');
  const links = email.text.split('\n').filter(line => line.startsWith('https://omahadogden.com/daycare-reply#'));
  expect(links).toHaveLength(4);
  for (const url of links) expect(email.html).toContain('href="' + url + '"');
  const [accept, opposite, , decline] = links.map(href => href.slice('https://omahadogden.com'.length));
  return { first, second, accept, opposite, decline };
}

export async function approveCare(page: Page) {
  await approve(page).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Booking approved' })).toBeVisible();
  await expect(page.getByText('This request is approved.')).toBeVisible();
  await expect(page.getByText('Decision email accepted by the email provider.')).toBeVisible();
  await expect(approve(page)).toHaveCount(0);
  await expect(decline(page)).toHaveCount(0);
}

export async function weeklyVisit(page: Page) {
  const booking = await pending(page, 'weekly');
  expect(booking.ongoing).toEqual([2]);
  expect(booking.visits).toHaveLength(8);
  await approveCare(page);
  await tab(page, 'Calendar');
  const date = addDays(booking.first, 7);
  await jump(page, date);
  await expect(column(page, date)).toContainText('2 Daycare Open');
  const controls = agenda(page, date).locator('.schedule-visit-controls');
  await controls.getByText('Manage Visit for Maple', { exact: true }).press('Enter');
  await expect(controls.getByLabel('Visit Date')).toHaveValue(date);
  return { booking, controls, date, target: addDays(date, 1) };
}

export async function move(page: Page, target: string, dropoff = '09:15', pickup = '16:45') {
  const controls = page.locator('.schedule-visit-controls:visible');
  await controls.getByLabel('Visit Date').fill(target);
  await controls.getByLabel('Drop-Off').fill(dropoff);
  await controls.getByLabel('Pickup').fill(pickup);
  await button(page, 'Reschedule This Visit').press('Enter');
}
