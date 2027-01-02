import { audit } from './audit';
import { type Page } from '@playwright/test';
import { button, day, details, expect, fillGuest, start, test, times } from './flow';

async function guestAudit(page: Page, state: string) {
  // Standardize the scroll position for a full-page scan. Also scroll each
  // potentially clipped target into view and verify its usable center.
  const targets = page.locator('.hero-carousel-controls button:visible, .booking-add:visible');
  for (const target of await targets.all()) {
    await target.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(target).toBeInViewport({ ratio: 0.98 });
    expect(await target.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.width >= 24 && r.height >= 24 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })).toBe(true);
  }
  await audit(page, state);
}

for (const width of [390, 1280]) {
  test('WCAG A and AA throughout the booking flow at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await start(page);
    await guestAudit(page, 'dates');
    await button(page, 'Repeat Weekly').press('Enter');
    await day(page, 8).press('Enter');
    await page.getByRole('checkbox', { name: 'Never Ends' }).press('Space');
    await guestAudit(page, 'recurring');
    await start(page);
    await details(page);
    await guestAudit(page, 'details');
    await fillGuest(page);
    await page.locator('input[name=customerPhone]').fill('234');
    const send = button(page, 'Send Request');
    await send.press('Enter');
    const error = page.locator('.booking-request [role=alert]');
    await expect(error).toBeFocused();
    await expect(error).toContainText('10-digit');
    await guestAudit(page, 'correction');
    await page.locator('input[name=customerPhone]').clear();
    await send.press('Enter');
    const receipt = page.locator('#booking-receipt-title');
    await expect(receipt).toBeFocused();
    // The guest can navigate away as soon as focus arrives. Do not wait for a later scroll.
    expect(await receipt.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const header = document.querySelector('#site-header')!.getBoundingClientRect();
      return bounds.top >= header.bottom && bounds.bottom <= innerHeight;
    })).toBe(true);
    await guestAudit(page, 'receipt');
    await button(page, 'Save for Next Time').press('Enter');
    await button(page, 'Request Another Booking').press('Enter');
    await button(page, 'Book Again').press('Enter');
    await expect(button(page, 'Book Again')).toHaveAttribute('aria-pressed', 'true');
    await guestAudit(page, 'book-again');
    await start(page);
    await details(page);
    await page.locator('.booking-saved-details summary').press('Enter');
    await expect(button(page, 'Use Saved Details')).toBeEnabled();
    const target = await page.locator('.booking-saved-dogs label').boundingBox();
    expect(target?.height).toBeGreaterThanOrEqual(44);
    await guestAudit(page, 'saved-settings');
  });
}

test('Keyboard announces date, dog count, time correction and approval terms without capacity', async ({ page }) => {
  await start(page);
  const plus = button(page, 'Add a Dog');
  await expect(plus).toHaveAccessibleDescription('1 dog selected.');
  await plus.press('Enter');
  await plus.press('Space');
  await expect(plus).toBeFocused();
  await expect(plus).toBeEnabled();
  await expect(page.locator('.booking-dog-count [aria-live=polite]')).toHaveText('3 dogs selected.');
  await expect(day(page, 8)).toHaveAccessibleName(/^\d{4}, \w{3}, \w{3} 8$/);
  await day(page, 8).press('Enter');
  const submit = button(page, 'Continue');
  await expect(submit).toHaveAccessibleDescription(/\$60\.00/);
  await submit.press('Enter');
  await expect(page.locator('select[name=dropoffTime]')).toBeFocused();
  await times(page);
  await submit.press('Enter');
  const heading = page.locator('#booking-request-title');
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleDescription(/Doggy Daycare.*8:30 AM.*5:15 PM.*3 dogs.*\$60\.00/);
  await expect(page.locator('.booking-inputs [role="status"][aria-atomic="true"]')).toBeEmpty();
  const step = page.locator('.booking-request > [aria-live="polite"][aria-atomic="true"]');
  await expect(step).not.toHaveAttribute('role', 'status');
  await expect(step).toHaveText(/Step 2 of 2.*Request Your Stay.*8:30 AM.*5:15 PM.*3 dogs.*\$60\.00/);
  // Engines that implement CSS reading-flow follow the desktop grid. Others
  // start in the summary, following the same DOM order as mobile.
  const followsGrid = await page.evaluate(() => CSS.supports('reading-flow', 'grid-rows'));
  const edit = button(page, /Edit Dates/);
  await page.keyboard.press('Tab');
  await expect(step).toBeEmpty();
  if (!followsGrid) {
    await expect(edit).toBeFocused();
    await page.keyboard.press('Tab');
  }
  await expect(page.getByRole('radio', { name: 'Text Us' })).toBeFocused();
  const weight = page.getByRole('spinbutton').first();
  await expect(weight).toHaveAccessibleName(/Dog Weight in pounds, maximum 20 pounds/i);
  await expect(weight).toHaveAccessibleDescription('Dog 1');
  const send = button(page, 'Send Request');
  await expect(send).toHaveAccessibleDescription(/\$60\.00.*email you to confirm your dates.*Pay after approval/);
  for (let i = 0; i < 35 && !await send.evaluate(el => document.activeElement === el); ++i) {
    await page.keyboard.press('Tab');
    await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return false;
      const r = el.getBoundingClientRect();
      const header = document.getElementById('site-header')?.getBoundingClientRect();
      const top = Math.max(0, header?.bottom ?? 0);
      if (r.bottom > top && r.top < innerHeight) return true;
      return { focus: el.getAttribute('name') ?? el.className, rect: r.toJSON(), top, height: innerHeight };
    })).toBe(true);
  }
  await expect(send).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(followsGrid ? edit : page.locator('input[name=customerPhone]')).toBeFocused();
});
