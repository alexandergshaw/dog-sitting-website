import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { button, day, details, expect, fillGuest, start, test, times } from './flow';

async function audit(page: Page, state: string) {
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
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const report = await new AxeBuilder({ page }).withTags([
    'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa',
  ]).analyze();
  expect(report.passes.length, state).toBeGreaterThan(0);
  await test.info().attach(state + '.json', {
    body: JSON.stringify({ violations: report.violations, incomplete: report.incomplete }),
    contentType: 'application/json',
  });
  const issues = report.violations.map(rule => ({
    rule: rule.id, help: rule.helpUrl, count: rule.nodes.length,
    examples: rule.nodes.slice(0, 2).map(n => [n.target, n.failureSummary]),
  }));
  expect.soft(issues, 'axe ' + state).toEqual([]);
}

for (const width of [390, 1280]) {
  test('WCAG A and AA throughout the booking flow at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await start(page);
    await audit(page, 'dates');
    await button(page, 'Repeat Weekly').press('Enter');
    await day(page, 8).press('Enter');
    await page.getByRole('checkbox', { name: 'Never Ends' }).press('Space');
    await audit(page, 'recurring');
    await start(page);
    await details(page);
    await audit(page, 'details');
    await fillGuest(page);
    await page.locator('input[name=customerPhone]').fill('234');
    const send = button(page, 'Send Booking Request');
    await send.press('Enter');
    const error = page.locator('.booking-request [role=alert]');
    await expect(error).toBeFocused();
    await expect(error).toContainText('10-digit');
    await audit(page, 'correction');
    await page.locator('input[name=customerPhone]').clear();
    await send.press('Enter');
    await expect(page.locator('#booking-receipt-title')).toBeFocused();
    await audit(page, 'receipt');
  });
}

test('Keyboard announces date, service maximum, time correction and approval terms', async ({ page }) => {
  await start(page);
  const plus = button(page, 'Add a Dog');
  await expect(plus).toHaveAccessibleDescription(/1 dog selected. Maximum 3/);
  await plus.press('Enter');
  await plus.press('Space');
  await expect(plus).toBeFocused();
  await expect(page.locator('.booking-dog-count [aria-live=polite]')).toHaveText('3 dogs selected. Maximum reached.');
  await expect(day(page, 8)).toHaveAccessibleName(/^\d{4}, \w{3}, \w{3} 8: 3 open spots$/);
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
  // Engines that implement CSS reading-flow follow the desktop grid. Others
  // start in the summary, following the same DOM order as mobile.
  const followsGrid = await page.evaluate(() => CSS.supports('reading-flow', 'grid-rows'));
  const edit = button(page, /Edit Dates/);
  await page.keyboard.press('Tab');
  if (!followsGrid) {
    await expect(edit).toBeFocused();
    await page.keyboard.press('Tab');
  }
  await expect(page.getByRole('radio', { name: 'Text Us' })).toBeFocused();
  const weight = page.getByRole('spinbutton').first();
  await expect(weight).toHaveAccessibleName(/Dog Weight in pounds, maximum 20 pounds/i);
  await expect(weight).toHaveAccessibleDescription('Dog 1');
  const send = button(page, 'Send Booking Request');
  await expect(send).toHaveAccessibleDescription(/\$60\.00.*email our decision.*Pay after approval/);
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
