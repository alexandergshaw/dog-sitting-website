import type { Locator, Page } from '@playwright/test';
import { addDays, agenda, approve, column, decline, signIn } from './admin-flow';
import { boarding, declined, pending, visualDay } from './admin-scene.mjs';
import { button, expect, test } from './flow';

const calendar = '/admin?section=calendar&date=' + visualDay;
const bookings = '/admin?section=bookings';
const request = (id: string) => bookings + '&request=' + id;

async function capture(page: Page, selector: string, name: string) {
  const target = page.locator(selector);
  await expect(target).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(252, 246, 236)');
  await expect(page.locator('.admin-layout')).toHaveCSS('color', 'rgb(62, 41, 29)');
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  // A locator screenshot follows its target. Check the outer gutters separately.
  const layout = await page.locator('.admin-layout').evaluate(node => {
    const { left, right } = node.getBoundingClientRect();
    const root = document.documentElement;
    return { overflow: root.scrollWidth - root.clientWidth, offset: Math.abs(left - (root.clientWidth - right)) };
  });
  expect(layout.overflow).toBeLessThanOrEqual(0);
  expect(layout.offset).toBeLessThanOrEqual(1);
  const width = page.viewportSize()!.width;
  if (process.platform === 'linux') {
    await expect(target).toHaveScreenshot(name + '-' + width + '.png', {
      animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0.2, maxDiffPixels: 80,
    });
  }
}

async function openSummary(container: Page | Locator, text: string) {
  await container.getByText(text, { exact: true }).press('Enter');
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe('Admin at ' + viewport.width, () => {
    test.use({ viewport });

    test('Sign in', async ({ page }) => {
      await page.goto('/admin');
      await expect(page.getByLabel('Admin Access Key')).toBeVisible();
      await capture(page, '.admin-layout', 'sign-in');
    });

    test.describe('Signed in', () => {
      test.beforeEach(async ({ page }) => {
        const seed = await page.request.post('/_fixture?scene=admin', { headers: { 'x-dog-den-test': 'local' } });
        expect(seed.ok()).toBeTruthy();
        await signIn(page);
      });

      test('Care Calendar with carryover, open slots and daily agenda', async ({ page }) => {
        await page.goto(calendar);
        await expect(page.locator('.boarding-date')).toHaveCount(7);
        const scrolls = await page.locator('.boarding-scroll').evaluate(node => node.scrollWidth > node.clientWidth);
        expect(scrolls).toBe(viewport.width === 390);
        await expect(page.locator('.boarding-segment')).toHaveCount(2);
        await expect(page.locator('.boarding-grid')).toContainText('Continued');
        await expect(column(page, visualDay)).toContainText('0 Boarding Open');
        await expect(column(page, visualDay)).toContainText('2 Daycare Open');
        await expect(agenda(page, visualDay)).toContainText('Maple');
        await expect(page.getByText('My Drives This Week (1)')).toBeVisible();
        await capture(page, '.admin-layout', 'calendar');
      });

      if (viewport.width === 390) {
        test('Care Calendar scrolled to the weekend', async ({ page }) => {
          await page.goto(calendar);
          const rail = page.locator('.boarding-scroll');
          await rail.scrollIntoViewIfNeeded();
          await rail.evaluate(node => { node.scrollLeft = node.scrollWidth; });
          await expect(page.locator('.boarding-date').last()).toBeInViewport({ ratio: 0.95 });
          await expect(page.locator('.boarding-date').first()).not.toBeInViewport();
          await capture(page, '#capacity-by-day', 'weekend');
        });
      }

      test('Reschedule and skip an individual daycare visit', async ({ page }) => {
        await page.goto(calendar);
        const day = agenda(page, visualDay);
        await openSummary(day, 'Manage Visit for Maple');
        await day.getByLabel('Visit Date').fill(addDays(visualDay, 1));
        await openSummary(day, 'Skip This Visit');
        await expect(button(page, 'Reschedule This Visit')).toBeEnabled();
        await expect(button(page, 'Confirm Skip')).toBeEnabled();
        await capture(page, '.schedule-day-disclosure[open]', 'visit');
      });

      test('Daily and default capacity editors', async ({ page }) => {
        await page.goto(calendar);
        await agenda(page, visualDay).getByRole('link', { name: /Edit Capacity/ }).press('Enter');
        await expect(page.getByRole('heading', { name: 'Capacity for ' + visualDay })).toBeVisible();
        const dateLines = await page.locator('#edit-day-capacity h2 time').evaluate(node => {
          const date = document.createRange();
          date.selectNodeContents(node);
          return date.getClientRects().length;
        });
        expect(dateLines).toBe(1);
        await expect(button(page, 'Save Daily Capacity')).toBeEnabled();
        await capture(page, '#capacity-settings', 'capacity');
      });

      test('Booking queue with upcoming stays and recent decisions', async ({ page }) => {
        await page.goto(bookings);
        await openSummary(page, 'Recent Decisions (1)');
        await expect(page.getByText('Upcoming Approved Bookings')).toBeVisible();
        await expect(approve(page)).toBeEnabled();
        await capture(page, '.admin-layout', 'queue');
      });

      test('Two-dog request with availability, confirmation preview and decisions', async ({ page }) => {
        await page.goto(request(pending.id));
        const availability = page.getByRole('region', { name: 'Current Availability' });
        await expect(availability).toContainText('Fits');
        await expect(availability).toContainText('Short by 1');
        await openSummary(page, 'Preview Customer Confirmation');
        await expect(page.getByText('Booking Confirmed for Piper and Louie')).toBeVisible();
        await expect(approve(page)).toBeEnabled();
        await expect(decline(page)).toBeEnabled();
        // Verify the live caption before stabilizing just its timestamp.
        const caption = availability.locator('p');
        await expect(caption).toHaveText(/^Checked \w{3} \d{1,2}, \d{1,2}:\d\d [AP]M Omaha time$/);
        await caption.evaluate(node => { node.textContent = 'Checked May 14, 10:30 AM Omaha time'; });
        await capture(page, '.admin-bookings', 'decision');
      });

      test('Approved stay with handoff changes and cancellation', async ({ page }) => {
        await page.goto(request(boarding.id));
        await openSummary(page, 'Manage Booking');
        await expect(button(page, 'Save Handoff Times')).toBeEnabled();
        await expect(button(page, 'Cancel Booking')).toBeEnabled();
        await capture(page, '.admin-bookings', 'approved');
      });

      test('Declined request with Nextdoor follow-up', async ({ page }) => {
        await page.goto(request(declined.id));
        await openSummary(page, 'Reply on Nextdoor');
        await expect(page.getByLabel('Decision Message to Copy')).toBeVisible();
        await expect(approve(page)).toHaveCount(0);
        await capture(page, '.admin-bookings', 'declined');
      });
    });
  });
}
