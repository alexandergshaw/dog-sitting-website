import type { Page } from '@playwright/test';
import { button, day, expect, limit, times } from './flow';

// Navigate through the real date input so the calendar and server checks
// share the same future month regardless of the runner's local clock.
const may = '2035-05-';
const first = may + '01'; // Tuesday
export const limited = may + '15';
export const send = (page: Page) => button(page, 'Send Booking Request');
export const dogs = (page: Page) => page.locator('.booking-dog');
export const price = (page: Page) => page.locator('.booking-price');
export const series = (page: Page) => page.locator('.booking-visit-list summary');

export async function calendar(page: Page) {
  await limit(page, may + '28', 0);
  await page.goto('/');
  await page.getByRole('link', { name: 'Check Daycare Dates' }).press('Enter');
  await expect(button(page, /Doggy Daycare/)).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('First Day', { exact: true }).fill(first);
  await expect(page.locator('.calendar-heading h4')).toHaveText('May 2035');
  await expect(day(page, 1)).toBeEnabled();
  await button(page, 'Clear Dates').press('Enter');
  await expect(day(page, 28)).toHaveAttribute('data-availability', 'full');
}

export type Care = 'day' | 'boarding' | 'weekly' | 'ongoing';

export async function choose(page: Page, care: Care, count = 1) {
  await calendar(page);
  if (care === 'boarding') await button(page, /Overnight Boarding/).press('Enter');
  const repeat = care === 'weekly' || care === 'ongoing';
  if (repeat) await button(page, 'Repeat Weekly').press('Enter');
  for (let i = 1; i < count; i++) await button(page, 'Add a Dog').press('Enter');
  await expect(page.locator('.booking-paws svg')).toHaveCount(count);
  await day(page, repeat ? 1 : 11).press('Enter');
  if (care === 'boarding') await day(page, 14).press('Enter');
  if (repeat) {
    await page.getByRole('checkbox', { name: 'Thursday' }).press('Space');
    if (care === 'ongoing') await page.getByRole('checkbox', { name: 'Never Ends' }).press('Space');
    await expect(series(page)).toContainText(care === 'ongoing' ? '16 visits' : '8 visits');
  }
  await times(page);
  await expect(page.locator('#calendar-status')).toContainText(/available|has 1 spot/i);
}

export async function requestStay(page: Page, care: Care = 'day', count = 1) {
  await choose(page, care, count);
  await button(page, 'Continue').press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Text Us', exact: true })).toBeChecked();
  await expect(dogs(page)).toHaveCount(count);
}

export async function fillDog(page: Page, index: number) {
  const profile = dogs(page).nth(index);
  const name = ['Maple', 'Piper', 'Louie'][index];
  await profile.getByLabel('Dog Name').fill(name);
  await profile.getByRole('spinbutton').fill(['14', '9', '18'][index]);
  await profile.getByRole('radio', { name: index === 1 ? 'No' : 'Yes', exact: true }).press('Space');
  await expect(profile).toHaveAccessibleName(name);
}

export async function addDog(page: Page, index: number) {
  await button(page, 'Add Another Dog').press('Enter');
  await expect(dogs(page).nth(index).getByLabel('Dog Name')).toBeFocused();
  await fillDog(page, index);
}

export async function pair(page: Page, care: Care) {
  await requestStay(page, care);
  await fillDog(page, 0);
  await addDog(page, 1);
  await page.locator('[name=email]').fill('guest@example.invalid');
  await page.locator('[name=customerPhone]').fill('4025550143');
  await expect(page.locator('.booking-dog-heading strong')).toHaveText(['Maple', 'Piper']);
  await expect(send(page)).toBeEnabled();
}

export async function receipt(page: Page, channel: 'text' | 'website' | 'nextdoor') {
  await pair(page, channel === 'text' ? 'ongoing' : channel === 'website' ? 'weekly' : 'boarding');
  if (channel !== 'text') {
    const name = channel === 'website' ? 'Request by Email' : 'Message on Nextdoor';
    await page.getByRole('radio', { name, exact: true }).press('Space');
  }
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect(page.locator('#booking-decision')).toContainText('The request for Maple and Piper is pending.');
  const state = async () => (await page.request.get('/_fixture')).json();
  await expect.poll(async () => (await state()).notices).toBe(1);
  const { queue, writes } = await state();
  expect(writes).toEqual([]);
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', channel, dogs: 2 });
  if (channel === 'text') expect(queue[0].ongoing).toEqual([2, 4]);
  if (channel !== 'nextdoor') expect(queue[0].visits).toHaveLength(channel === 'text' ? 16 : 8);

  // Validate the generated identifier and follow-up first. Only the random
  // token changes for the comparison. Keep layouts and message text visible.
  const reference = 'ODD-' + queue[0].id.replaceAll('-', '').slice(0, 12).toUpperCase();
  const token = page.locator('.booking-reference strong');
  await expect(token).toHaveText(reference);
  const fixed = 'ODD-A1500001CED0';
  await token.evaluate((node, value) => { node.textContent = value; }, fixed);
  const message = page.getByLabel('Message to Copy');
  if (channel === 'website') {
    await expect(message).toHaveCount(0);
  } else {
    await expect(message).toHaveValue(new RegExp(reference));
    await message.evaluate((node: HTMLTextAreaElement, args) => {
      node.value = node.value.replace(args.reference, args.fixed);
    }, { reference, fixed });
    const link = page.locator('.booking-receipt-follow-up a');
    await expect(link).toHaveAttribute('href', channel === 'text' ? /^sms:/ : /^https:\/\/(www\.)?nextdoor\.com\//);
  }
}
