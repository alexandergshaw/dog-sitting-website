import { Temporal } from '@js-temporal/polyfill';
import { agenda, approve, approveCare, addDays, column, decline, jump, move, offerTwo, pending, readState, signIn, tab, weeklyVisit } from './admin-flow';
import { button, expect, limit, test } from './flow';

test('Admin requires a session, rejects a wrong key and signs out', async ({ page }) => {
  await page.goto('/admin?section=bookings');
  await expect(page.getByRole('navigation', { name: 'Admin Sections' })).toHaveCount(0);
  await page.getByLabel('Admin Access Key').fill('x'.repeat(43));
  await button(page, 'Sign In').press('Enter');
  await expect(page.getByRole('status')).toContainText('didn’t match');
  await signIn(page);
  await button(page, 'Sign Out').press('Enter');
  await expect(button(page, 'Sign In')).toBeVisible();
  await page.goto('/admin?section=calendar');
  await expect(page.getByLabel('Admin Access Key')).toBeVisible();
  await expect(page.getByText('Care Calendar')).toHaveCount(0);
});

test('Email replies are per date, safe to preview, and await the owner before booking', async ({ page }) => {
  test.setTimeout(90_000);
  const { first, second, accept, opposite, decline } = await offerTwo(page);
  const before = await readState(page);
  const guest = await page.context().newPage();
  await guest.setViewportSize({ width: 390, height: 820 });
  await guest.goto(accept);
  await expect(button(guest, 'Accept Date')).toBeVisible();
  await expect(guest).toHaveURL(/\/daycare-reply$/);
  await expect(guest.getByRole('main')).not.toContainText('guest@example.invalid');
  expect((await readState(page)).queue).toEqual(before.queue);
  await button(guest, 'Accept Date').press('Enter');
  await expect(guest.getByRole('heading', { name: 'Date Accepted' })).toBeVisible();
  await guest.goto(opposite);
  await expect(guest.getByRole('heading', { name: 'Date Accepted' })).toBeVisible();
  await expect(button(guest, 'Decline Date')).toHaveCount(0);
  await guest.goto(decline);
  await button(guest, 'Decline Date').press('Enter');
  await expect(guest.getByRole('heading', { name: 'Date Declined' })).toBeVisible();
  await guest.close();
  const after = await readState(page);
  expect(after.mail).toHaveLength(2);
  expect(after.writes).toEqual([]);
  await page.reload();
  const review = page.locator('#visit-review');
  await expect(review).toContainText('Customer accepted');
  await expect(review).toContainText('Customer declined');
  await review.getByRole('link', { name: 'Review Visits', exact: true }).press('Enter');
  await expect(review.getByLabel('Decision for ' + second).locator('option[value=accept]')).toHaveCount(0);
  await review.getByLabel('Decision for ' + first).selectOption('accept');
  await expect(review.getByRole('checkbox')).toHaveCount(0);
  await review.getByLabel('Decision for ' + second).selectOption('decline');
  await button(page, 'Send Decisions').press('Enter');
  await expect(review).toContainText('Agreed Date Changes');
  const saved = await readState(page);
  expect(saved.queue[1]).toMatchObject({ first: addDays(first, 1), last: addDays(first, 1), status: 'approved' });
  expect(saved.writes).toHaveLength(3);
  expect(saved.mail).toHaveLength(3);
  await page.goto(accept);
  await expect(page.getByRole('heading', { name: 'Link Unavailable' })).toBeVisible();
});

test('Care Calendar separates a weekly request, confirms an agreed alternate and keeps later weeks pending', async ({ page }) => {
  test.setTimeout(90_000);
  const { first, id } = await pending(page, 'weekly');
  const second = addDays(first, 7), third = addDays(first, 14), alternate = addDays(third, 1);
  await tab(page, 'Calendar');
  await page.getByRole('link', { name: 'Review Visits', exact: true }).press('Enter');
  const panel = page.locator('#visit-review');
  await expect(agenda(page, first).getByRole('link', { name: 'Maple · Review Visits' })).toBeVisible();
  await expect(column(page, first)).toContainText('3 Daycare Open');
  const decision = (date: string) => panel.getByLabel('Decision for ' + date);
  await expect(button(page, 'Send Decisions')).toBeDisabled();
  await decision(first).selectOption('approve');
  await decision(second).selectOption('decline');
  await decision(third).selectOption('suggest');
  await panel.getByLabel('Alternate for ' + third).fill(alternate);
  await expect(panel.getByLabel(/Approved Visits Total/)).toHaveValue('20.00');
  await panel.getByLabel(/Personal Note/).fill('Would Wednesday work?');
  await button(page, 'Send Decisions').press('Enter');
  await expect(panel).toContainText('Saved decisions');
  const split = await readState(page);
  expect(split.queue).toMatchObject([
    { id, first, last: first, status: 'approved', confirmationEmail: { totalCents: 2000 } },
    { first: third, status: 'pending' }, { first: addDays(first, 21), status: 'pending', ongoing: [2] },
  ]);
  expect(split.queue[0].ongoing).toBeUndefined();
  expect(split.writes).toHaveLength(3);
  expect(split.mail).toHaveLength(2);
  expect(split.mail[1]).toMatchObject({ calendar: true, text: expect.stringContaining('Would Wednesday work?') });
  for (const heading of ['Confirmed Visits', 'Declined Visits', 'Suggested Dates', 'Still Pending']) {
    expect(split.mail[1].text).toContain(heading);
    expect(split.mail[1].html).toContain(heading);
  }
  await panel.getByRole('link', { name: 'Review Visits', exact: true }).first().press('Enter');
  await decision(third).selectOption('accept');
  const agreed = panel.getByRole('checkbox', { name: /customer agreed/ });
  await button(page, 'Send Decisions').press('Enter');
  await expect(agreed).not.toBeChecked();
  expect((await readState(page)).mail).toHaveLength(2);
  await agreed.press('Space');
  await button(page, 'Send Decisions').press('Enter');
  await expect(panel).toContainText('Agreed Date Changes');
  const done = await readState(page);
  expect(done.queue[1]).toMatchObject({ first: alternate, last: alternate, status: 'approved' });
  expect(done.queue[2]).toMatchObject({ status: 'pending', ongoing: [2] });
  expect(done.writes).toHaveLength(6);
  expect(done.mail).toHaveLength(3);
  await jump(page, third);
  await expect(column(page, third)).toContainText('3 Daycare Open');
  await expect(column(page, alternate)).toContainText('2 Daycare Open');
});

test('Bulk approval respects fixed daycare exceptions and only reserves the selected visits', async ({ page }) => {
  const { first, visits } = await pending(page, 'fixed');
  const [one, two, three, four] = visits!;
  expect(visits).toHaveLength(4);
  await limit(page, two, 0);
  await page.getByRole('link', { name: 'Review Visits in Care Calendar' }).press('Enter');
  const panel = page.locator('#visit-review');
  const decision = (date: string) => panel.getByLabel('Decision for ' + date);
  await decision(three).selectOption('decline');
  await button(page, 'Approve Open Dates (2)').press('Enter');
  await expect(decision(one)).toHaveValue('approve');
  await expect(decision(two)).toHaveValue('hold');
  await expect(decision(three)).toHaveValue('decline');
  await expect(decision(four)).toHaveValue('approve');
  await expect(panel.getByLabel(/Approved Visits Total/)).toHaveValue('40.00');
  await button(page, 'Send Decisions').press('Enter');
  await expect(panel).toContainText('Saved decisions');
  const state = await readState(page);
  expect(state.queue).toMatchObject([
    { status: 'approved', visits: [first, four] }, { status: 'pending', visits: [two] },
  ]);
  expect(state.writes).toHaveLength(3);
  expect(state.mail).toHaveLength(2);
  expect(state.mail[1].calendar).toBe(true);
  await jump(page, three);
  await expect(column(page, three)).toContainText('3 Daycare Open');
  await jump(page, four);
  await expect(column(page, four)).toContainText('2 Daycare Open');
});

test('Partial daycare decisions recover from a capacity conflict without losing the proposed date', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const { first } = await pending(page, 'weekly');
  await page.getByRole('link', { name: 'Review Visits in Care Calendar' }).press('Enter');
  const second = addDays(first, 7), alternate = addDays(second, 1);
  const panel = page.locator('#visit-review');
  await panel.getByLabel('Decision for ' + first).selectOption('approve');
  await panel.getByLabel('Decision for ' + second).selectOption('suggest');
  await panel.getByLabel('Alternate for ' + second).fill(alternate);
  await limit(page, first, 0);
  await button(page, 'Send Decisions').press('Enter');
  await expect(panel.getByRole('alert')).toContainText('too few open spots');
  await expect(panel.getByLabel('Alternate for ' + second)).toHaveValue(alternate);
  expect((await readState(page)).queue).toHaveLength(1);
  await panel.getByLabel('Decision for ' + first).selectOption('decline');
  await expect(panel.getByLabel(/Approved Visits Total/)).toHaveCount(0);
  await button(page, 'Send Decisions').press('Enter');
  await expect(panel).toContainText('Saved decisions');
  const state = await readState(page);
  expect(state.writes).toEqual([]);
  expect(state.mail).toHaveLength(2);
  expect(state.mail[1]).toMatchObject({ calendar: false, subject: expect.stringContaining('Suggested Daycare Dates') });
  expect(state.mail[1].text).not.toMatch(/Venmo|Booking Confirmed|Add to Calendar/);
  expect(state.queue.map(item => item.status)).toEqual(['reviewed', 'pending', 'pending']);
});

test('Approving boarding commits the stay, both handoffs, total and one guest email', async ({ page }) => {
  const { first, last, id } = await pending(page, 'boarding');
  await page.getByLabel(/Personal Note/).fill('Please bring a leash.');
  await page.getByLabel(/Booking Total/).fill('37.50');
  await approveCare(page);
  await page.reload();
  await expect(page.getByText('This request is approved.')).toBeVisible();
  const state = await readState(page);
  expect(state.approval).toBeUndefined();
  expect(state.queue).toMatchObject([{ id, status: 'approved', confirmationEmail: {
    note: 'Please bring a leash.', totalCents: 3750, sentAt: expect.any(Number),
  } }]);
  expect(state.mail).toHaveLength(2);
  expect(state.mail[1]).toMatchObject({ to: 'guest@example.invalid', subject: expect.stringMatching(/^Booking Confirmed/),
    calendar: true, text: expect.stringContaining('Please bring a leash.') });
  const master = 'dogden' + id.replaceAll('-', '');
  expect(state.writes.map(w => w.id).sort()).toEqual([master, master + 'd', master + 'p']);
  expect(state.writes.find(w => w.id === master)?.data).toMatchObject({
    start: { date: first }, end: { date: addDays(last, 1) },
  });
  await tab(page, 'Calendar');
  await jump(page, first);
  const bar = page.locator('.boarding-segment');
  await expect(bar).toHaveCount(1);
  await expect(bar.getByRole('link', { name: 'Maple' })).toBeVisible();
  await expect(bar).toContainText(/Drop-Off.*8:30 AM.*Pickup.*5:15 PM/);
  await expect(bar).toHaveCSS('grid-column-start', '2');
  await expect(bar).toHaveCSS('grid-column-end', '5');
  for (const date of [first, addDays(first, 1), last]) {
    await expect(column(page, date)).toContainText('1 Boarding Open');
    await expect(column(page, date)).toContainText('3 Daycare Open');
  }
  await expect(column(page, addDays(last, 1))).toContainText('2 Boarding Open');
  await expect(agenda(page, first).locator('.schedule-handoff')).toHaveCount(1);
  await bar.getByRole('link', { name: 'Maple' }).press('Enter');
  await expect(page.getByText('This request is approved.')).toBeVisible();
});

test('Declining daycare sends a single decision without holding a spot', async ({ page }) => {
  const { first, id } = await pending(page, 'daycare');
  const stale = await page.context().newPage();
  await stale.goto('/admin?section=bookings');
  await expect(approve(stale)).toBeEnabled();
  await page.getByLabel(/Personal Note/).fill('Please check next week.');
  await decline(page).press('Enter');
  await expect(page.getByRole('status')).toContainText('Booking request declined');
  await page.reload();
  await expect(page.getByText('This request is declined.')).toBeVisible();
  await expect(approve(page)).toHaveCount(0);
  await expect(decline(page)).toHaveCount(0);
  // A previously opened tab must never reverse a decision or issue another email.
  await approve(stale).press('Enter');
  await expect(stale.getByRole('status')).toContainText('no longer pending');
  await stale.close();
  const state = await readState(page);
  expect(state.queue).toMatchObject([{ id, status: 'declined' }]);
  expect(state.mail).toHaveLength(2);
  expect(state.mail[1]).toMatchObject({ to: 'guest@example.invalid', calendar: false,
    subject: expect.stringMatching(/^Booking Request Declined/), text: expect.stringContaining('Please check next week.') });
  expect(state.writes).toEqual([]);
  await tab(page, 'Calendar');
  await jump(page, first);
  await expect(agenda(page, first)).toContainText('No scheduled care or handoffs');
  await expect(column(page, first)).toContainText('3 Daycare Open');
});

test('Approval rechecks capacity and keeps the request pending if the last spot is lost', async ({ page }) => {
  const { first } = await pending(page, 'daycare');
  await limit(page, first, 0);
  await approve(page).press('Enter');
  await expect(page.getByRole('status')).toContainText('no longer enough verified slots');
  await expect(decline(page)).toBeEnabled();
  await expect(page.locator('.admin-availability-rows')).toContainText('Short by 1');
  await expect(page.getByRole('link', { name: /Edit Capacity/ }).first()).toHaveAttribute('href', new RegExp('date=' + first));
  await expect(page.getByRole('link', { name: 'Email About Dates' })).toHaveAttribute('href', /^mailto:/);
  const state = await readState(page);
  expect(state.queue[0].status).toBe('pending');
  expect(state.approval).toBeUndefined();
  expect(state.mail).toHaveLength(1);
  expect(state.writes).toEqual([]);
});

const localTime = (instant: string) =>
  Temporal.Instant.from(instant).toZonedDateTimeISO('America/Chicago').toPlainDateTime().toString({ smallestUnit: 'minute' });

test('Moving one Tuesday updates only its three instances and preserves both neighboring weeks', async ({ page }) => {
  const { booking, date, target } = await weeklyVisit(page);
  await move(page, target);
  await expect(agenda(page, target).getByRole('status')).toContainText('updated in Google Calendar');
  await page.reload();
  await expect(column(page, date)).toContainText('3 Daycare Open');
  await expect(column(page, target)).toContainText('2 Daycare Open');
  await expect(agenda(page, target).locator('.schedule-handoff')).toHaveCount(2);
  const state = await readState(page);
  expect(state.change).toBeUndefined();
  expect(state.queue[0]).toMatchObject({ id: booking.id, visits: booking.visits, ongoing: [2], status: 'approved' });
  const exceptions = state.queue[0].visitExceptions!;
  expect(Object.keys(exceptions)).toEqual([date]);
  expect(exceptions[date].times).toEqual({ dropoff: target + 'T09:15', pickup: target + 'T16:45' });
  const patches = state.writes.slice(3);
  expect(state.writes).toHaveLength(6);
  expect(patches.map(w => w.part).sort()).toEqual(['dropoff', 'pickup', 'stay']);
  for (const patch of patches) expect(patch).toMatchObject({ original: date, method: 'PATCH' });
  expect(patches.find(w => w.part === 'stay')!.data).toEqual({ start: { date: target }, end: { date: addDays(target, 1) } });
  for (const [part, start, end] of [['dropoff', '08:45', '09:45'], ['pickup', '16:15', '17:15']]) {
    const data = patches.find(w => w.part === part)!.data;
    expect(localTime(data.start!.dateTime!)).toBe(target + 'T' + start);
    expect(localTime(data.end!.dateTime!)).toBe(target + 'T' + end);
  }
  await jump(page, date);
  await expect(agenda(page, date)).toContainText('No scheduled care or handoffs');
  for (const neighbor of [addDays(date, -7), addDays(date, 7)]) {
    await jump(page, neighbor);
    await expect(column(page, neighbor)).toContainText('2 Daycare Open');
    const day = agenda(page, neighbor);
    await day.getByText('Manage Visit for Maple').press('Enter');
    await expect(day.getByLabel('Drop-Off', { exact: true })).toHaveValue('08:30');
    await expect(day.getByLabel('Pickup', { exact: true })).toHaveValue('17:15');
  }
});

test('A skipped visit cancels the three instances for that day only', async ({ page }) => {
  const { controls, date, booking } = await weeklyVisit(page);
  await controls.getByText('Skip This Visit', { exact: true }).press('Enter');
  await button(page, 'Confirm Skip').press('Enter');
  await expect(agenda(page, date).getByRole('status')).toContainText('skipped in Google Calendar');
  await page.reload();
  await expect(agenda(page, date)).toContainText('No scheduled care or handoffs');
  await expect(column(page, date)).toContainText('3 Daycare Open');
  const { queue, writes, change } = await readState(page);
  expect(change).toBeUndefined();
  expect(queue[0]).toMatchObject({ status: 'approved', visits: booking.visits, ongoing: [2] });
  expect(Object.keys(queue[0].visitExceptions!)).toEqual([date]);
  expect(queue[0].visitExceptions![date].times).toBeNull();
  expect(writes.slice(3).map(w => w.part).sort()).toEqual(['dropoff', 'pickup', 'stay']);
  for (const patch of writes.slice(3)) {
    expect(patch).toMatchObject({ method: 'PATCH', original: date, data: { status: 'cancelled' } });
  }
  await jump(page, addDays(date, 7));
  await expect(page.getByText('Manage Visit for Maple')).toBeVisible();
});

test('Visit conflicts leave the original times and all Google instances untouched', async ({ page }) => {
  const { date, target } = await weeklyVisit(page);
  await move(page, addDays(date, 7));
  await expect(agenda(page, date).getByRole('status')).toContainText('already has a visit');
  await limit(page, target, 0);
  await page.reload();
  await agenda(page, date).getByText('Manage Visit for Maple').press('Enter');
  await move(page, target);
  await expect(agenda(page, date).getByRole('status')).toContainText('no longer enough verified slots');
  const state = await readState(page);
  expect(state.change).toBeUndefined();
  expect(state.writes).toHaveLength(3);
  expect(state.queue[0].visitExceptions).toBeUndefined();
  await expect(column(page, date)).toContainText('2 Daycare Open');
  await expect(column(page, target)).toContainText('0 Daycare Open');
});

test('Resuming an interrupted visit sync patches only the missing pickup', async ({ page }) => {
  const { date, target } = await weeklyVisit(page);
  const fixture = async (flag: string) => {
    const response = await page.request.post('/_fixture?' + flag, { headers: { 'x-dog-den-test': 'local' } });
    expect(response.ok()).toBeTruthy();
  };
  await fixture('interruptPickup');
  await move(page, target);
  await expect(agenda(page, date).getByRole('status')).toContainText('could not be verified');
  const partial = await readState(page);
  expect(partial.change?.visit).toMatchObject({ original: date, prepared: true });
  expect(partial.writes.slice(3).map(w => w.part).sort()).toEqual(['dropoff', 'stay']);
  expect(partial.queue[0].visitExceptions).toBeUndefined();
  await fixture('expireLease');
  await page.reload();
  await button(page, 'Retry Visit Sync').press('Enter');
  await expect(agenda(page, target).getByRole('status')).toContainText('updated in Google Calendar');
  const after = await readState(page);
  expect(after.change).toBeUndefined();
  expect(after.writes.slice(0, 5)).toEqual(partial.writes);
  expect(after.writes.slice(5)).toMatchObject([{ method: 'PATCH', original: date, part: 'pickup' }]);
  expect(after.queue[0].visitExceptions![date].times?.pickup).toBe(target + 'T16:45');
});

test('Calendar capacity overrides affect only one day and restore its defaults', async ({ page }) => {
  await signIn(page);
  const today = await page.getByLabel('Jump to Date').inputValue();
  const date = addDays(today, 9 - new Date(today).getUTCDay());
  await jump(page, date);
  await agenda(page, date).getByRole('link', { name: /Edit Capacity/ }).press('Enter');
  const form = page.locator('#edit-day-capacity');
  const daycare = form.getByRole('group', { name: 'Daycare', exact: true });
  await daycare.getByLabel('Total Slots').fill('5');
  await daycare.getByLabel('Booked Slots').fill('1');
  await button(page, 'Save Availability').press('Enter');
  await expect(column(page, date)).toContainText('4 Daycare Open');
  await page.reload();
  await expect(column(page, date)).toContainText('4 Daycare Open');
  await expect(column(page, date)).toContainText('2 Boarding Open');
  await expect(column(page, addDays(date, 1))).toContainText('3 Daycare Open');
  await button(page, 'Use Daily Default').press('Enter');
  await expect(column(page, date)).toContainText('3 Daycare Open');
  expect((await readState(page)).writes).toEqual([]);
});

test('Drive assignments and private obligations persist without changing booked capacity', async ({ page }) => {
  const { first } = await pending(page, 'daycare');
  await approveCare(page);
  await tab(page, 'Calendar');
  await jump(page, first);
  const day = agenda(page, first);
  await button(page, 'Mark My Drive for Maple Pickup').press('Enter');
  await expect(day.getByRole('status')).toContainText('Drive assignment saved');
  await expect(page.getByText('My Drives This Week (1)')).toBeVisible();
  await page.getByText('Add Obligation', { exact: true }).press('Enter');
  await page.getByLabel('Title', { exact: true }).fill('Refill water');
  await button(page, 'Save Obligation').press('Enter');
  await expect(day.getByText('Refill water', { exact: true })).toBeVisible();
  await page.reload();
  const editObligation = day.getByText('Edit Obligation', { exact: true });
  await expect(editObligation).toHaveAccessibleName('Edit Obligation — Refill water');
  await editObligation.press('Enter');
  await day.getByLabel('Title', { exact: true }).fill('Refill bowls');
  await day.getByRole('button', { name: 'Save Obligation' }).press('Enter');
  await expect(day.getByText('Refill bowls', { exact: true })).toBeVisible();
  await page.reload();
  await expect(editObligation).toHaveAccessibleName('Edit Obligation — Refill bowls');
  await editObligation.press('Enter');
  await button(page, 'Remove Obligation').press('Enter');
  await expect(day.getByRole('status')).toContainText('Obligation removed');
  await button(page, 'Remove Drive for Maple Pickup').press('Enter');
  await expect(page.getByText('My Drives This Week (0)')).toBeVisible();
  await expect(column(page, first)).toContainText('2 Daycare Open');
  expect((await readState(page)).writes).toHaveLength(3);
});
