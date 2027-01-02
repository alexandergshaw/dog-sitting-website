import { button, day, details, expect, fillGuest, limit, start, test, times } from './flow';
import { calendar, choose, fillDog, limited, send, series, skipVisit } from './customer-flow';
import { expectRequestCalendar } from './request-calendar';

for (const boarding of [true, false]) {
  test((boarding ? 'Boarding' : 'Daycare') + ' lets guests request more dogs than the private service limit', async ({ page }) => {
    await start(page, boarding);
    await expectRequestCalendar(page);
    const plus = button(page, 'Add a Dog');
    const minus = button(page, 'Remove a Dog');
    await expect(minus).toBeDisabled();
    await plus.press('Space');
    await plus.press('Enter');
    await plus.press('Space');
    await expect(plus).toHaveAccessibleDescription('4 dogs selected.');
    await expect(plus).toBeEnabled();
    await minus.press('Enter');
    await expect(plus).toHaveAccessibleDescription('3 dogs selected.');
  });
}

test('A full intervening day stays in the daycare range, price and pending request', async ({ page, request }) => {
  await start(page);
  const date = await day(page, 9).locator('time').getAttribute('datetime');
  await limit(page, date!, 0);
  await start(page);
  await expectRequestCalendar(page);
  const first = await day(page, 8).locator('time').getAttribute('datetime');
  const last = await day(page, 10).locator('time').getAttribute('datetime');
  await day(page, 8).press('Enter');
  await expect(day(page, 8).locator('.calendar-paw')).toHaveCount(1);
  await expect(day(page, 8).locator('.calendar-paw')).toHaveCSS('fill', 'rgb(150, 71, 31)');
  await expect(day(page, 8).locator('.calendar-digit')).toHaveCSS('color', 'rgb(255, 250, 242)');
  await day(page, 10).press('Enter');
  await expect(page.locator('.calendar-print .calendar-digit')).toHaveText(['8', '10']);
  await expect(day(page, 9).locator('.calendar-paw')).toHaveCount(0);
  await expect(day(page, 9)).toHaveAttribute('data-range-position', 'inside');
  await expect(day(page, 9)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Add a Dog')).toBeEnabled();
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$60\.00/);
  await times(page);
  await button(page, 'Continue').press('Enter');
  await fillGuest(page);
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect(page.locator('.booking-receipt')).not.toContainText(/spots?|short by|full|capacity/i);
  await expect.poll(async () => (await (await request.get('/_fixture')).json()).notices).toBe(1);
  const { queue, mail, writes } = await (await request.get('/_fixture')).json();
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', first, last });
  expect(mail[0].to).toBe('owner@example.invalid');
  expect(mail[0].text).toContain('0 spots open · Short by 1');
  expect(writes).toEqual([]);
});

test('Dog changes stay local and preserve entered names even after the selected date fills up', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', req => { if (req.method() === 'POST') posts.push(req.url()); });
  await start(page);
  const date = await day(page, 8).locator('time').getAttribute('datetime');
  await details(page);
  await fillGuest(page);
  const add = button(page, 'Add Another Dog');
  await add.press('Enter');
  const names = page.getByRole('textbox', { name: 'Dog Name' });
  await expect(names.nth(1)).toBeFocused();
  await names.nth(1).fill('Piper');
  await page.getByLabel('Age (Optional)').nth(1).fill('8 months');
  await page.getByLabel('Breed (Optional)').nth(1).fill('Terrier mix');
  await expect(send(page)).toHaveAccessibleDescription(/\$40\.00/);
  await limit(page, date!, 0);
  await add.press('Enter');
  await expect(names.nth(2)).toBeFocused();
  await expect(send(page)).toHaveAccessibleDescription(/\$60\.00/);
  await expect(add).toBeEnabled();
  await expect(send(page)).toBeEnabled();
  await expect(page.locator('.booking-inputs [aria-live=polite]').filter({ hasText: '3 dogs selected.' })).toHaveCount(1);
  await button(page, /Edit Dates/).press('Enter');
  await expect(button(page, 'Continue')).toBeEnabled();
  await expect(button(page, 'Add a Dog')).toBeEnabled();
  await button(page, 'Remove a Dog').press('Enter');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$40\.00/);
  await button(page, 'Continue').press('Enter');
  await expect(names.first()).toHaveValue('Maple');
  await expect(names.nth(1)).toHaveValue('Piper');
  await expect(page.getByLabel('Age (Optional)').nth(1)).toHaveValue('8 months');
  await expect(page.getByLabel('Breed (Optional)').nth(1)).toHaveValue('Terrier mix');
  await expect(add).toBeEnabled();
  expect(posts).toEqual([]);
});

test('Configured rates follow adding and removing a second dog without losing the first', async ({ page, request }) => {
  const update = await request.post('/_fixture?rates=custom', { headers: { 'x-dog-den-test': 'local' } });
  expect(update.ok()).toBeTruthy();
  await start(page);
  await expect(button(page, /Overnight Boarding/)).toContainText('$35');
  await details(page);
  await fillGuest(page);
  const send = button(page, 'Send Request');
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

test('Cross-month boarding charges by night and accepts a full pickup day', async ({ page, request }) => {
  const closed = await request.post('/_fixture?day=2035-06-02&places=0&boarding=0', { headers: { 'x-dog-den-test': 'local' } });
  expect(closed.ok()).toBeTruthy();
  await calendar(page);
  await page.getByRole('link', { name: 'Request Boarding' }).press('Enter');
  await expect(button(page, /Overnight Boarding/)).toHaveAttribute('aria-pressed', 'true');
  await day(page, 30).press('Enter');
  await button(page, 'Next Month').press('Enter');
  await expect(page.locator('.calendar-heading h4')).toHaveText('June 2035');
  await day(page, 2).press('Enter');
  await expect(day(page, 1)).toHaveAttribute('data-range-position', 'inside');
  await expect(day(page, 2)).toHaveAttribute('data-range-position', 'end');
  await expect(page.locator('.calendar-print .calendar-digit')).toHaveText(['2']);
  await times(page);
  await expect(button(page, 'Add a Dog')).toBeEnabled();
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$60\.00/);
  await button(page, 'Continue').press('Enter');
  await expect(button(page, 'Add Another Dog')).toBeEnabled();
  await fillGuest(page);
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect.poll(async () => (await (await request.get('/_fixture')).json()).notices).toBe(1);
  const { queue, writes, mail } = await (await request.get('/_fixture')).json();
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', service: 'boarding', first: '2035-05-30', last: '2035-06-02' });
  expect(mail[0].text).toMatch(/Jun 2.*0 spots open · Short by 1/);
  expect(writes).toEqual([]);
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
  await skipVisit(page, limited);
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
  await page.getByRole('link', { name: 'Request Daycare' }).press('Enter');
  await expect(page).toHaveURL(/#availability$/);
  await expect(restore).toBeVisible();
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'false');
  await expect(day(page, 15).locator('.calendar-series-mark')).toHaveCount(0);
  await expect(day(page, 15).locator('.calendar-paw')).toHaveCount(0);
  await expect(page.locator('.calendar-print .calendar-digit')).toHaveText(['1', '8', '22']);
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

test('Restore only returns active weekday skips and leaves full dates selectable', async ({ page }) => {
  await limit(page, limited, 1);
  await limit(page, '2035-05-17', 1);
  await choose(page, 'weekly', 2);
  const thursday = page.getByRole('checkbox', { name: 'Thursday' });
  const next = button(page, 'Continue');
  await skipVisit(page, limited);
  await skipVisit(page, '2035-05-17');
  await expect(button(page, 'Restore 2 Skipped Visits')).toBeVisible();
  await thursday.press('Space');
  await button(page, 'Restore 1 Skipped Visit').press('Enter');
  await expect(page.locator('#calendar-guidance')).toBeFocused();
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'true');
  await expect(next).toBeEnabled();
  await expect(next).toHaveAccessibleDescription(/\$160\.00/);
  await thursday.press('Space');
  await expect(day(page, 17)).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Restore 1 Skipped Visit')).toBeVisible();
  // Pin the end date before using the calendar itself to skip a day.
  await page.getByLabel('Repeats Through', { exact: true }).fill('2035-05-27');
  await day(page, 15).press('Enter');
  await expect(button(page, 'Restore 2 Skipped Visits')).toBeVisible();
  await expect(series(page)).toContainText('6 visits');
  await expect(next).toBeEnabled();
  // Extending a series keeps its two skips and the same in-site request button.
  const end = page.getByLabel('Repeats Through', { exact: true });
  await end.fill('2035-07-31');
  await expect(page.getByRole('link', { name: 'Email Your Dates' })).toHaveCount(0);
  await expect(series(page)).toContainText('25 visits');
  await expect(next).toHaveAccessibleDescription(/\$1,000\.00/);
  await next.press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  const summary = page.locator('.booking-summary .booking-visit-list p');
  await expect(summary).toContainText('Tue, Jul 31');
  await expect(summary).not.toContainText(/May 15|May 17/);
  await button(page, 'Edit Dates & Times').press('Enter');
  await expect(button(page, 'Restore 2 Skipped Visits')).toBeVisible();
  await end.fill('2035-05-16');
  await expect(button(page, 'Restore 1 Skipped Visit')).toBeVisible();
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Clear Dates').press('Enter');
  await day(page, 1).press('Enter');
  await expect(button(page, /Restore .*Skipped/)).toHaveCount(0);
  await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'true');
  await expect(day(page, 17)).toHaveAttribute('aria-pressed', 'true');
  await expect(next).toBeEnabled();
});

for (const boarding of [true, false]) {
  test('Long ' + (boarding ? 'boarding' : 'daycare') + ' uses the standard pending request', async ({ page, request }) => {
    await choose(page, boarding ? 'boarding' : 'day');
    await page.getByLabel(boarding ? 'Pickup Date' : 'Last Day', { exact: true }).fill('2036-06-01');
    const total = boarding ? /\$7,740\.00/ : /\$7,760\.00/;
    const next = button(page, 'Continue');
    await expect(next).toHaveAccessibleDescription(total);
    await next.press('Enter');
    await expect(page.locator('#booking-request-title')).toBeFocused();
    await fillGuest(page);
    await expect(send(page)).toHaveAccessibleDescription(total);
    await send(page).press('Enter');
    await expect(page.locator('#booking-receipt-title')).toBeFocused();
    await expect(page.locator('.booking-reference')).toBeVisible();
    const { queue, writes } = await (await request.get('/_fixture')).json();
    expect(writes).toEqual([]);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ status: 'pending', service: boarding ? 'boarding' : 'daycare',
      first: '2035-05-11', last: '2036-06-01', channel: 'text' });
  });
}

test('Long weekly daycare preserves visits after a year and sends one request with all skips', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await choose(page, 'weekly');
  await skipVisit(page, limited);
  await page.getByLabel('Repeats Through', { exact: true }).fill('2036-07-31');
  await expect(series(page)).toContainText('131 visits');
  await button(page, 'Show More Visits').press('Enter');
  await expect(page.locator('.booking-visit-options button').nth(120)).toBeFocused();
  await skipVisit(page, '2036-07-29');
  await expect(series(page)).toContainText('130 visits');
  const next = button(page, 'Continue');
  await expect(next).toHaveAccessibleDescription(/\$2,600\.00/);
  await next.press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
  await fillGuest(page);
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect(page.locator('.booking-receipt summary')).toContainText('130 visits');
  await expect(page.locator('.booking-reference')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const { queue, writes } = await (await request.get('/_fixture')).json();
  expect(writes).toEqual([]);
  expect(queue).toHaveLength(1);
  expect(queue[0]).toMatchObject({ status: 'pending', service: 'daycare', first: '2035-05-01', last: '2036-07-31' });
  expect(queue[0].ongoing).toBeUndefined();
  expect(queue[0].visits).toHaveLength(130);
  expect(queue[0].visits).not.toContain(limited);
  expect(queue[0].visits).not.toContain('2036-07-29');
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
  const offline = channel === 'website';
  test(name + ' creates one pending request and one simulated notice ' +
    (offline ? 'without Google Calendar' : 'on a full date'), async ({ page, request }) => {
    if (offline) {
      const result = await request.post('/_fixture?offline=1', { headers: { 'x-dog-den-test': 'local' } });
      expect(result.ok()).toBeTruthy();
    } else {
      await start(page);
      const date = await day(page, 8).locator('time').getAttribute('datetime');
      await limit(page, date!, 0);
    }
    await start(page);
    await expectRequestCalendar(page);
    await details(page);
    await page.getByRole('radio', { name, exact: true }).press('Space');
    await fillGuest(page);
    await page.getByLabel('Age (Optional)').fill('2 years');
    await page.getByLabel('Breed (Optional)').fill('Poodle <mix>');
    await send(page).press('Enter');
    await expect(page.locator('#booking-receipt-title')).toBeFocused();
    await expect(page.locator('#booking-receipt-title')).toHaveAccessibleDescription(/Maple is pending/);
    await expect.poll(async () => (await (await request.get('/_fixture')).json()).notices).toBe(1);
    const { queue, mail, writes } = await (await request.get('/_fixture')).json();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ status: 'pending', channel, dogs: 1,
      details: { dogName: 'Maple', weight: 14, age: '2 years', breed: 'Poodle <mix>' } });
    expect(mail[0].text).toContain('Age: 2 years · Breed: Poodle <mix>');
    expect(mail[0].html).toContain('Age: 2 years · Breed: Poodle &lt;mix&gt;');
    await expect(page.locator('.booking-receipt')).not.toContainText(/Poodle|2 years/);
    expect(writes).toEqual([]);
    expect(mail[0].to).toBe('owner@example.invalid');
    expect(mail[0].text).toContain(offline ? 'Availability couldn’t be checked' : '0 spots open · Short by 1');
    await expect(page.locator('.booking-receipt')).not.toContainText(/spots?|short by|full|capacity|availability/i);
  });
}
