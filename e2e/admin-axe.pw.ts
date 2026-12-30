import { audit } from './audit';
import { addDays, agenda, approve, approveCare, column, decline, jump, move, offerTwo, pending, signIn, tab, weeklyVisit } from './admin-flow';
import { button, expect, test } from './flow';

for (const width of [390, 1280]) {
  test('Daycare email response and receipt at ' + width, async ({ page }) => {
    test.setTimeout(90_000);
    const { decline } = await offerTwo(page);
    await page.setViewportSize({ width, height: 850 });
    await page.goto(decline);
    await expect(button(page, 'Decline Date')).toBeVisible();
    await audit(page, 'reply-preview');
    await button(page, 'Decline Date').press('Enter');
    await expect(page.getByRole('heading', { name: 'Date Declined' })).toBeVisible();
    await audit(page, 'reply-receipt');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('Mixed daycare decisions in the Care Calendar at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const { first } = await pending(page, 'weekly');
    await page.getByRole('link', { name: 'Review Visits in Care Calendar' }).press('Enter');
    await page.getByLabel('Decision for ' + first).selectOption('approve');
    const second = addDays(first, 7);
    await page.getByLabel('Decision for ' + second).selectOption('suggest');
    await page.getByLabel('Alternate for ' + second).fill(addDays(second, 1));
    await expect(page.getByLabel(/Approved Visits Total/)).toHaveValue('20.00');
    await expect(button(page, 'Send Decisions')).toBeEnabled();
    await audit(page, 'daycare-decisions-' + width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('Admin login, both decision controls and decision result at ' + width, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/admin');
    const input = page.getByLabel('Admin Access Key');
    await input.focus();
    await page.keyboard.press('Tab');
    await expect(button(page, 'Sign In')).toBeFocused();
    await audit(page, 'sign-in');
    const booking = await pending(page, 'boarding');
    await page.getByText('Preview Customer Confirmation', { exact: true }).press('Enter');
    const note = page.getByLabel(/Personal Note/);
    await note.focus();
    await page.keyboard.press('Tab');
    await expect(approve(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(decline(page)).toBeFocused();
    await audit(page, 'pending');
    if (width === 390) {
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toContainText('Booking request declined');
      await audit(page, 'declined');
    } else {
      await page.keyboard.press('Shift+Tab');
      await expect(approve(page)).toBeFocused();
      await approveCare(page);
      await audit(page, 'approved');
      await tab(page, 'Calendar');
      await jump(page, booking.first);
      await expect(page.locator('.boarding-segment')).toHaveCount(1);
      await audit(page, 'boarding-timeline');
    }
  });

  test('Care Calendar with a recurring visit, correction and moved day at ' + width, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 850 });
    const { date, target, controls } = await weeklyVisit(page);
    await expect(page.getByRole('region', { name: 'Care Calendar' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Daily Agenda' })).toBeVisible();
    await expect(column(page, date)).toHaveAccessibleName(/2 Boarding Open.*2 Daycare Open/);
    await expect(page.locator('.boarding-scroll')).toHaveAccessibleName('Boarding Stays');
    await expect(controls.getByLabel('Drop-Off')).toHaveValue('08:30');
    await expect(controls.getByLabel('Pickup')).toHaveValue('17:15');
    await button(page, 'Reschedule This Visit').focus();
    await page.keyboard.press('Tab');
    await expect(controls.getByText('Skip This Visit', { exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(button(page, 'Confirm Skip')).toBeFocused();
    await audit(page, 'visit-controls');
    await move(page, target, '17:15', '08:30');
    await expect(agenda(page, date).getByRole('status')).toContainText('Pickup must be after drop-off');
    await audit(page, 'visit-error');
    await page.reload();
    await agenda(page, date).getByText('Manage Visit for Maple', { exact: true }).press('Enter');
    await move(page, target);
    await expect(agenda(page, target).getByRole('status')).toContainText('updated in Google Calendar');
    await audit(page, 'visit-moved');
    await agenda(page, target).getByRole('link', { name: /Edit Capacity/ }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Capacity for ' + target })).toBeVisible();
    await audit(page, 'capacity');
  });
}

test('Remaining admin sections expose named navigation and pass WCAG scans', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for (const section of ['Operations', 'Photos', 'Rates', 'Reviews', 'Appearance', 'Site Icons', 'Text Styles', 'Alerts']) {
    await tab(page, section);
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await audit(page, section.toLowerCase().replaceAll(' ', '-'));
  }
});
