import { button, day, details, expect, fillGuest, limit, start, test, times } from './flow';
import { choose, fillDog, limited, send, series } from './customer-flow';

for (const boarding of [true, false]) {
  test((boarding ? 'Boarding' : 'Daycare') + ' respects the service limit on every activation', async ({ page }) => {
    await start(page, boarding);
    const max = boarding ? 2 : 3;
    const plus = button(page, 'Add a Dog');
    const minus = button(page, 'Remove a Dog');
    await expect(minus).toBeDisabled();
    for (let i = 1; i < max; ++i) await plus.press('Space');
    await expect(plus).toBeDisabled();
    await plus.press('Enter');
    await plus.press('Space');
    await expect(page.locator('.booking-paws svg')).toHaveCount(max);
    await minus.press('Enter');
    await expect(plus).toBeEnabled();
  });
}

test('An intervening day limits a stay and changing to a shorter stay restores availability', async ({ page }) => {
  await start(page);
  const date = await day(page, 9).locator('time').getAttribute('datetime');
  await limit(page, date!, 1);
  await start(page);
  await day(page, 8).press('Enter');
  await day(page, 10).press('Enter');
  await expect(button(page, 'Add a Dog')).toBeDisabled();
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$60\.00/);
  await button(page, 'Clear Dates').press('Enter');
  await day(page, 8).press('Enter');
  await expect(button(page, 'Add a Dog')).toBeEnabled();
});

test('Changing availability survives editing without losing entered dog names', async ({ page }) => {
  await start(page);
  const date = await day(page, 8).locator('time').getAttribute('datetime');
  await details(page);
  await fillGuest(page);
  const add = button(page, 'Add Another Dog');
  await add.press('Enter');
  const names = page.getByRole('textbox', { name: 'Dog Name' });
  await expect(names.nth(1)).toBeFocused();
  await names.nth(1).fill('Piper');
  await expect(button(page, 'Send Booking Request')).toHaveAccessibleDescription(/\$40\.00/);
  await limit(page, date!, 1);
  await add.press('Enter');
  await expect(add).toBeDisabled();
  await expect(button(page, 'Send Booking Request')).toBeDisabled();
  await button(page, /Edit Dates/).press('Enter');
  await expect(button(page, 'Continue')).toBeDisabled();
  await expect(button(page, 'Add a Dog')).toBeDisabled();
  await button(page, 'Remove a Dog').press('Enter');
  await expect(button(page, 'Add a Dog')).toBeDisabled();
  await button(page, 'Continue').press('Enter');
  await expect(names.first()).toHaveValue('Maple');
  await expect(add).toBeDisabled();
});

test('Configured rates follow adding and removing a second dog without losing the first', async ({ page, request }) => {
  const update = await request.post('/_fixture?rates=custom', { headers: { 'x-dog-den-test': 'local' } });
  expect(update.ok()).toBeTruthy();
  await start(page);
  await expect(button(page, /Overnight Boarding/)).toContainText('$35');
  await details(page);
  await fillGuest(page);
  const send = button(page, 'Send Booking Request');
  await expect(send).toHaveAccessibleDescription(/\$22\.50/);
  await button(page, 'Add Another Dog').press('Enter');
  const names = page.getByRole('textbox', { name: 'Dog Name' });
  await expect(names.nth(1)).toBeFocused();
  await names.nth(1).fill('Piper');
  await expect(send).toHaveAccessibleDescription(/\$45\.00/);
  await button(page, /Remove Piper/).press('Enter');
  await expect(names).toHaveCount(1);
  await expect(names.first()).toHaveValue('Maple');
  await expect(send).toHaveAccessibleDescription(/\$22\.50/);
});

test('Boarding charges by night and checks the pickup day', async ({ page }) => {
  await start(page, true);
  const pickup = await day(page, 11).locator('time').getAttribute('datetime');
  await limit(page, pickup!, 1);
  await start(page, true);
  await day(page, 8).press('Enter');
  await day(page, 11).press('Enter');
  await times(page);
  await expect(button(page, 'Add a Dog')).toBeDisabled();
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$60\.00/);
  await button(page, 'Continue').press('Enter');
  await expect(button(page, 'Add Another Dog')).toBeDisabled();
});

test('Weekly daycare switches from a finite estimate to ongoing weekly pricing', async ({ page }) => {
  await start(page);
  await button(page, 'Repeat Weekly').press('Enter');
  await day(page, 8).press('Enter');
  await expect(page.locator('.booking-visit-list summary')).toContainText('4 visits');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$80\.00/);
  await page.getByRole('checkbox', { name: 'Never Ends' }).press('Space');
  await expect(page.locator('.booking-visit-list summary')).toContainText('8 visits');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/per week.*\$20\.00/i);
  await button(page, 'Add a Dog').press('Space');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/per week.*\$40\.00/i);
});

test('Skipped dates survive weekday edits and stay out of the actual weekly request', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await limit(page, limited, 1);
  await choose(page, 'weekly', 2);
  await button(page, 'Skip This Visit').press('Enter');
  const restore = button(page, 'Restore 1 Skipped Visit');
  const tuesday = page.getByRole('checkbox', { name: 'Tuesday' });
  const friday = page.getByRole('checkbox', { name: 'Friday' });
  const next = button(page, 'Continue');
  await friday.press('Space');
  await expect(friday).toBeFocused();
  await expect(series(page)).toContainText('11 visits');
  await expect(next).toHaveAccessibleDescription(/\$440\.00/);
  await tuesday.press('Space');
  await expect(series(page)).toContainText('8 visits');
  await expect(restore).toHaveCount(0);
  await tuesday.press('Space');
  await expect(restore).toBeVisible();
  await friday.press('Space');
  await page.getByRole('checkbox', { name: 'Thursday' }).press('Space');
  await button(page, /Doggy Daycare/).press('Enter');
  await page.getByRole('link', { name: 'Check Daycare Dates' }).press('Enter');
  await expect(page).toHaveURL(/#availability$/);
  await expect(restore).toBeVisible();
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'false');
  await expect(day(page, 15).locator('.calendar-series-mark')).toHaveCount(0);
  await expect(series(page)).toContainText('3 visits');
  await expect(next).toHaveAccessibleDescription(/\$120\.00/);
  await next.press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  await button(page, 'Edit Dates & Times').press('Enter');
  await expect(restore).toBeVisible();
  await next.press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  await expect(page.locator('.booking-summary .booking-visit-list summary')).toContainText('3 visits');
  await expect(page.locator('.booking-summary .booking-visit-list p')).toHaveText('Tue, May 1 · Tue, May 8 · Tue, May 22');
  await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
  await fillDog(page, 0);
  await fillDog(page, 1);
  await page.locator('[name=email]').fill('guest@example.invalid');
  await expect(send(page)).toHaveAccessibleDescription(/\$120\.00/);
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  const { queue, writes } = await (await request.get('/_fixture')).json();
  expect(writes).toEqual([]);
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', dogs: 2, first: '2035-05-01', last: '2035-05-22',
    visits: ['2035-05-01', '2035-05-08', '2035-05-22'] });
});

test('Restore only returns active weekday skips and rechecks their capacity', async ({ page }) => {
  await limit(page, limited, 1);
  await limit(page, '2035-05-17', 1);
  await choose(page, 'weekly', 2);
  const thursday = page.getByRole('checkbox', { name: 'Thursday' });
  const next = button(page, 'Continue');
  await button(page, 'Skip These Visits').press('Enter');
  await expect(button(page, 'Restore 2 Skipped Visits')).toBeVisible();
  await thursday.press('Space');
  await button(page, 'Restore 1 Skipped Visit').press('Enter');
  await expect(page.locator('#calendar-guidance')).toBeFocused();
  await expect(day(page, 15)).toHaveAttribute('data-conflict', 'true');
  await expect(next).toBeDisabled();
  await thursday.press('Space');
  await expect(day(page, 17)).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Restore 1 Skipped Visit')).toBeVisible();
  await button(page, 'Skip This Visit').press('Enter');
  await expect(series(page)).toContainText('6 visits');
  await expect(next).toBeEnabled();
  await page.getByLabel('Repeats Through', { exact: true }).fill('2035-05-16');
  await expect(button(page, 'Restore 1 Skipped Visit')).toBeVisible();
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Clear Dates').press('Enter');
  await day(page, 1).press('Enter');
  await expect(button(page, /Restore .*Skipped/)).toHaveCount(0);
  await expect(button(page, 'Skip These Visits')).toBeVisible();
  await expect(next).toBeDisabled();
});

test('Rover uses its own rates and leaves the local queue empty', async ({ page, request }) => {
  await start(page);
  await details(page);
  await page.getByRole('radio', { name: /Rover/ }).press('Space');
  await expect(page.getByText(/Rover handles rates, payment/)).toBeVisible();
  await expect(page.locator('.booking-review button[type=submit]')).toHaveAccessibleName(/Rover/);
  expect((await (await request.get('/_fixture')).json()).queue).toHaveLength(0);
});

for (const [name, channel] of [['Text Us', 'text'], ['Request by Email', 'website'], ['Message on Nextdoor', 'nextdoor']]) {
  test(name + ' creates one pending request and one simulated notice', async ({ page, request }) => {
    await start(page);
    await details(page);
    await page.getByRole('radio', { name, exact: true }).press('Space');
    await fillGuest(page);
    await button(page, 'Send Booking Request').press('Enter');
    await expect(page.locator('#booking-receipt-title')).toBeFocused();
    await expect(page.locator('#booking-receipt-title')).toHaveAccessibleDescription(/Maple is pending/);
    await expect.poll(async () => (await (await request.get('/_fixture')).json()).notices).toBe(1);
    const { queue } = await (await request.get('/_fixture')).json();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ status: 'pending', channel, dogs: 1, details: { dogName: 'Maple', weight: 14 } });
  });
}
