import { button, day, details, expect, fillGuest, start, test } from './flow';
import { pair } from './customer-flow';
import type { Page } from '@playwright/test';

type Cue = { id: string; tag: string; duration: number; delay: number; ink: boolean };
type GuestWindow = Window & { cues: Cue[] };
const cues = (page: Page) => page.evaluate(() => (window as unknown as GuestWindow).cues);
const names = async (page: Page) => (await cues(page)).map(cue => cue.id);

test.use({ reducedMotion: 'no-preference' });

// Observe real calls, including ones that already finished on slower runners.
// No timers, animation mocks or screenshots at arbitrary points in a transition.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const log: Cue[] = [];
    (window as unknown as GuestWindow).cues = log;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (typeof options === 'object' && options?.id?.startsWith('guest-')) {
        const ink = animation.effect instanceof KeyframeEffect &&
          animation.effect.getKeyframes().some(frame => Number(frame.opacity) > 0);
        log.push({ id: options.id, tag: this.tagName.toLowerCase(), ink,
          duration: Number(options.duration), delay: options.delay ?? 0 });
      }
      return animation;
    };
  });
});

test('Carousels wait for a guest and keep focus on the controls', async ({ page }) => {
  await page.goto('/');
  const photo = button(page, 'Next Photo');
  await expect(photo).toBeVisible();
  await photo.focus();
  expect(await cues(page)).toEqual([]);
  await photo.press('Enter');
  await expect.poll(() => names(page)).toContain('guest-photoNext');
  await expect(photo).toBeFocused();
  await button(page, 'Previous Review').press('Space');
  await expect.poll(() => names(page)).toContain('guest-previous');
  await expect(button(page, 'Previous Review')).toBeFocused();
});

test('Dog count, selected day and amount respond immediately without moving the grid', async ({ page }) => {
  await start(page);
  const plus = button(page, 'Add a Dog');
  const date = day(page, 8);
  await date.press('Enter');
  await expect(date).toHaveAttribute('aria-pressed', 'true');
  // Keyboard focus can scroll the viewport. Measure the cell in document space.
  const position = () => date.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY, width, height };
  });
  const before = await position();
  await plus.press('Space');
  await expect(page.locator('.booking-paws svg')).toHaveCount(2);
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$40\.00/);
  expect(await position()).toEqual(before);
  expect(await names(page)).toEqual(expect.arrayContaining(['guest-tap', 'guest-paw', 'guest-settle']));
  await plus.press('Enter');
  await expect(plus).toBeDisabled();
  const atLimit = await cues(page);
  await plus.press('Enter');
  expect(await cues(page)).toEqual(atLimit);
  expect(atLimit.filter(c => c.id === 'guest-paw').map(c => c.tag)).toEqual(['svg', 'svg']);
  await button(page, 'Remove a Dog').press('Enter');
  await expect(page.locator('.booking-paws svg')).toHaveCount(2);
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$40\.00/);
});

test('Reduced motion takes effect during an accent and leaves all controls usable', async ({ page }) => {
  await start(page);
  const plus = button(page, 'Add a Dog');
  // Hold this real animation to make a mid-flight preference change deterministic.
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (typeof options === 'object' && options?.id === 'guest-paw') animation.pause();
      return animation;
    };
  });
  const held = () => page.locator('.booking-paws').evaluate(e => e.getAnimations({ subtree: true }).length);
  await plus.press('Enter');
  await expect.poll(held).toBe(1);
  await plus.press('Enter');
  await expect(page.locator('.booking-paws svg')).toHaveCount(3);
  expect(await held()).toBe(1);
  expect(await page.locator('.booking-paws svg:last-child').evaluate(e => e.getAnimations().length)).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(held).toBe(0);
  const prior = await cues(page);
  await button(page, 'Remove a Dog').press('Enter');
  await button(page, 'Remove a Dog').press('Enter');
  await details(page);
  await fillGuest(page);
  await button(page, 'Send Booking Request').press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect(page.locator('.booking-paw-trail')).toBeHidden();
  expect(await cues(page)).toEqual(prior);
});

test('Mobile receipt leaves three brief prints only after a new request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await details(page);
  await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
  await fillGuest(page);
  expect(await names(page)).not.toContain('guest-print');
  await button(page, 'Send Booking Request').click();
  const heading = page.locator('#booking-receipt-title');
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleName('Request Received');
  await expect(heading).toHaveAccessibleDescription(/Maple is pending/);
  const prints = heading.locator('.booking-paw-trail svg');
  await expect(prints).toHaveCount(3);
  await expect(prints.first()).toBeVisible();
  const marks = (await cues(page)).filter(c => c.id === 'guest-print');
  expect(marks.map(c => c.delay)).toEqual([0, 80, 160]);
  expect(marks.every(c => c.ink && c.duration + c.delay < 750)).toBe(true);
  await expect.poll(() => heading.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(prints.last()).toHaveCSS('opacity', '0');
  expect(await heading.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('Unsupported animation never blocks a booking or keyboard focus', async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.animate = () => { throw new DOMException('Unsupported', 'NotSupportedError'); };
  });
  await start(page);
  await button(page, 'Repeat Weekly').press('Enter');
  await button(page, 'One-Time').press('Enter');
  await details(page);
  await fillGuest(page);
  await expect(button(page, 'Send Booking Request')).toBeEnabled();
});

test('Forgetting a preset in another tab updates count and price silently', async ({ page, context }) => {
  await pair(page, 'day');
  await page.locator('.booking-saved-details summary').press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(button(page, 'Forget Saved Details')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/');
  await expect(button(other, 'Forget Saved Details')).toBeVisible();
  await start(page);
  await button(page, 'Book Again').press('Enter');
  await day(page, 8).press('Enter');
  const next = button(page, 'Continue');
  await expect(next).toHaveAccessibleDescription(/\$40\.00/);
  const prior = await cues(page);
  await button(other, 'Forget Saved Details').press('Enter');
  await expect(next).toHaveAccessibleDescription(/\$20\.00/);
  await expect(page.locator('.booking-paws svg')).toHaveCount(1);
  expect(await cues(page)).toEqual(prior);
});

test('Pressed controls keep their outer hit area and admin stays static', async ({ page }) => {
  await page.goto('/');
  const photo = button(page, 'Next Photo');
  await photo.scrollIntoViewIfNeeded();
  const box = await photo.boundingBox();
  if (!box) throw Error('Missing photo control');
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await photo.evaluate(el => el.getAnimations().forEach(a => a.finish()));
  expect(await photo.boundingBox()).toEqual(box);
  await page.mouse.up();
  await expect.poll(() => names(page)).toContain('guest-photoNext');
  await page.goto('/admin');
  await expect(button(page, 'Sign In')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('.site-nav .nav-booking')).toHaveCSS('transition-duration', '0s');
});
