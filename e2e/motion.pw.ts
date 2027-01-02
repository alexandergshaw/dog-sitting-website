import { button, day, details, expect, fillGuest, limit, start, test, times } from './flow';
import { pair, skipVisit } from './customer-flow';
import type { Page } from '@playwright/test';

type Cue = { id: string; tag: string; duration: number; delay: number; ink: boolean; date?: string };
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
        log.push({ id: options.id, tag: this.tagName.toLowerCase(), ink, date: this.closest('time')?.dateTime,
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
  const opening = page.locator('.hero-photo');
  await expect(opening.locator('img')).toHaveAttribute('alt', /George and Milo resting in two wicker chairs/);
  await expect(opening.locator('figcaption')).toHaveText('George and Milo on the deck.');
  await expect(opening.locator('.hero-photo-slide')).toHaveAttribute('aria-label', /^1 of /);
  await photo.focus();
  expect(await cues(page)).toEqual([]);
  await photo.press('Enter');
  await expect.poll(() => names(page)).toContain('guest-photoNext');
  await expect(photo).toBeFocused();
  await expect(opening.locator('.hero-photo-slide')).toHaveAttribute('aria-label', /^2 of /);
  await button(page, 'Previous Photo').press('Enter');
  await expect(opening.locator('img')).toHaveAttribute('alt', /George and Milo resting in two wicker chairs/);
  await button(page, 'Previous Review').press('Space');
  await expect.poll(() => names(page)).toContain('guest-previous');
  await expect(button(page, 'Previous Review')).toBeFocused();
  const hero = page.locator('.hero-review');
  const quote = await hero.locator('blockquote').innerText();
  await expect(hero.locator('article')).toHaveText(quote);
  await expect(hero.getByRole('status')).toHaveText(`Review 3 of 3. ${quote.slice(1, -1)}`);
  await expect(page.locator('.review-card')).toHaveCount(3);
  await expect(page.locator('.review-card blockquote').last()).toHaveText(quote);
  await expect(page.locator('.review-card > :not(blockquote), .hero-review article > :not(blockquote)')).toHaveCount(0);
});

test('Deliberate links introduce each service and greet guests at the calendar once', async ({ page }) => {
  await page.goto('/#availability', { waitUntil: 'networkidle' });
  await page.locator('.den-scene img').evaluateAll(images => Promise.all(images.map(async image => {
    const art = image as HTMLImageElement;
    art.loading = 'eager';
    await art.decode();
  })));
  const request = page.locator('.site-nav .nav-booking');
  const rates = page.getByRole('link', { name: 'View Rates' });
  await rates.scrollIntoViewIfNeeded();
  await rates.focus();
  expect(await cues(page)).toEqual([]);
  await rates.click();
  await expect.poll(() => names(page)).toContain('guest-ball');
  await expect.poll(() => names(page)).toContain('guest-doze');
  const serviceCues = await cues(page);
  expect(serviceCues.filter(c => c.id === 'guest-ball').map(c => c.delay)).toEqual([60, 95, 130]);
  expect(serviceCues.filter(c => c.id === 'guest-wag').map(c => c.delay)).toEqual([135, 180, 225, 270, 315, 360]);
  expect(serviceCues.filter(c => c.id === 'guest-doze').map(c => c.delay)).toEqual([710, 845, 980]);
  expect(serviceCues.every(c => c.ink && c.tag === (c.id === 'guest-wag' ? 'g' : 'path'))).toBe(true);
  for (const [dog, color] of [['george', '#f3e0c9'], ['milo', '#cb6c31']]) {
    const marks = page.locator('[data-scene=daycare] [data-ink=wag][data-dog=' + dog + '] path:last-child');
    expect(await marks.evaluateAll(paths => paths.map(p => p.getAttribute('stroke')))).toEqual([color, color, color]);
  }
  await request.press('Enter');
  await expect.poll(() => names(page)).toContain('guest-blink');
  await expect(page.locator('.calendar-welcome')).toBeInViewport({ ratio: .95 });
  await request.press('Enter');
  await expect(page.locator('[data-ink=blink]')).toHaveCSS('opacity', '0');
  await page.locator('.site-nav a[href="/#rates"]').press('Enter');
  await expect(page.locator('[data-scene=daycare]')).toBeInViewport();
  expect(await names(page)).toEqual([...serviceCues.map(c => c.id), 'guest-blink',
    'guest-flick', 'guest-flick', 'guest-flick']);
});

test('Hover is once per visit and primary press plays before release without a second click replay', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  for (const [scene, cue, batch] of [
    ['welcome', 'blink', 1], ['daycare', 'ball', 3], ['boarding', 'doze', 3],
    ['gallery', 'sniff', 2], ['peek', 'flick', 2],
  ] as const) {
    const art = page.locator('[data-scene=' + scene + ']');
    const play = art.getByRole('button');
    await page.mouse.move(2, 2);
    await play.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const start = (await names(page)).length;
    const count = async () => (await names(page)).slice(start).filter(n => n === 'guest-' + cue).length;
    const finished = () => expect.poll(() => art.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await play.hover();
    await expect.poll(count).toBe(batch);
    await finished();
    await play.hover({ position: { x: 6, y: 6 } });
    await page.mouse.down();
    await expect.poll(count).toBe(2 * batch);
    await page.mouse.up();
    await finished();
    expect(await count()).toBe(2 * batch);
    await play.press('Enter');
    await expect.poll(count).toBe(3 * batch);
    await expect(play).toBeFocused();
    await finished();
    await page.mouse.move(2, 2);
    await play.hover();
    await expect.poll(count).toBe(4 * batch);
  }
  await expect(page).toHaveURL('/');
  await expect(page.locator('.calendar-day[aria-pressed=true]')).toHaveCount(0);
});

test('Resident drawings respond independently and stay on the edges of the right photos', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  const residents = page.locator('.resident-dogs');
  const frames = async () => residents.locator('.dog-photo').evaluateAll(photos => photos.map(photo => {
    const rect = photo.getBoundingClientRect();
    return [rect.left, rect.top + scrollY, rect.width, rect.height];
  }));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const gallery = page.getByRole('region', { name: 'Our Guests' });
    const watcher = gallery.getByRole('button', { name: 'Play George’s curious sniff' });
    const dog = (await watcher.boundingBox())!;
    const header = (await gallery.locator('header').boundingBox())!;
    expect(dog.x + dog.width).toBeCloseTo(header.x + header.width, 0);
    for (const item of [gallery.getByRole('heading'), gallery.getByRole('link')]) {
      const bounds = (await item.boundingBox())!;
      expect(bounds.x + bounds.width).toBeLessThan(dog.x);
    }
    expect(dog.y + dog.height).toBeLessThan((await gallery.getByRole('list').boundingBox())!.y);
    await gallery.evaluate(section => section.setAttribute('dir', 'rtl'));
    expect((await watcher.boundingBox())!.x).toBeCloseTo(dog.x, 1);
    await gallery.evaluate(section => section.removeAttribute('dir'));
    const [george, milo] = await frames();
    expect(Math.abs(george[1] - milo[1])).toBeLessThan(1);
    expect(Math.abs(george[3] - milo[3])).toBeLessThan(1);
    for (const [i, name] of ['george', 'milo'].entries()) {
      const portrait = residents.locator('figure').nth(i);
      const pose = portrait.locator('[data-scene=' + name + ']');
      await expect(pose.locator('img')).toHaveAttribute('src', '/illustrations/' + name + '.webp');
      const p = (await portrait.locator('.dog-photo').boundingBox())!;
      const a = (await pose.boundingBox())!;
      const edge = p.y + (i ? p.height : 0);
      expect(a.y).toBeLessThan(edge);
      expect(a.y + a.height).toBeGreaterThan(edge);
      expect(a.x).toBeGreaterThanOrEqual(p.x);
      expect(a.x + a.width).toBeLessThanOrEqual(p.x + p.width + 1);
      if (i) expect(a.x).toBeGreaterThan(p.x + p.width * .6);
      else {
        const title = (await residents.locator('h2').boundingBox())!;
        expect(a.y).toBeGreaterThanOrEqual(title.y + title.height);
      }
    }
  }
  await residents.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const before = await frames();
  for (const [name, cue, step] of [['george', 'guest-doze', 135], ['milo', 'guest-wag', 45]] as const) {
    const art = residents.locator('[data-scene=' + name + ']');
    const play = art.getByRole('button');
    const count = async () => (await names(page)).filter(id => id === cue).length;
    const finished = () => expect.poll(() => art.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await play.hover();
    await expect.poll(count).toBe(3);
    expect((await cues(page)).filter(item => item.id === cue).map(item => item.delay)).toEqual([0, step, 2 * step]);
    await finished();
    await page.mouse.down();
    await expect.poll(count).toBe(6);
    await page.mouse.up();
    await finished();
    await play.press('Space');
    await expect.poll(count).toBe(9);
    await expect(play).toBeFocused();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(residents.getByRole('button')).toHaveCount(0);
  // Firefox can vary fractional DOMRect coordinates by ~0.00006 CSS px after scrolling.
  expect(await frames()).toEqual(before.map(frame => frame.map(value => expect.closeTo(value, 2))));
  await expect(page).toHaveURL('/');
});

test('Service drawings stay above the titles and paired rates share aligned rows', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 352, 355, 359, 360, 375, 390, 430, 540, 541, 760, 761, 900, 901, 1159, 1160, 1440, 1920]) {
    await page.setViewportSize({ width, height: 840 });
    const [daycare, boarding] = await page.locator('.care-card').evaluateAll(cards => cards.map(card => {
      const box = (selector: string) => card.querySelector(selector)!.getBoundingClientRect();
      const art = box('.care-picture');
      const drawing = box('.care-picture img');
      const ink = box('.care-picture svg');
      const target = box('.care-picture button');
      const scale = drawing.width / target.width;
      const rows = ['h3', 'p', 'dt', 'dd', 'a'].map(selector => box(selector).top);
      const inset = ['h3', 'p', 'dt', 'a'].every(selector => Math.abs(box(selector).left - art.left) < 1);
      const text = document.createRange();
      text.selectNodeContents(card.querySelector('a')!);
      return { rows, scale, inkWidth: ink.width, drawingWidth: drawing.width, target: target.width,
        lines: text.getClientRects().length, above: art.bottom < rows[0], inset, overflow: card.scrollWidth > card.clientWidth,
        link: box('a').height, left: card.getBoundingClientRect().left };
    }));
    for (const card of [daycare, boarding]) {
      expect(card.inkWidth).toBeCloseTo(card.drawingWidth, 1);
      expect(card, String(width)).toMatchObject({ above: true, inset: true, overflow: false, lines: 1 });
      expect(card.link).toBeGreaterThanOrEqual(44);
    }
    expect(boarding.scale).toBeCloseTo(.97, 2);
    expect(daycare.scale).toBeCloseTo(1, 2);
    expect(boarding.target).toBeCloseTo(daycare.target, 0);
    if (width >= 360) {
      expect(boarding.left).toBeGreaterThan(daycare.left);
      daycare.rows.forEach((top, i) => expect(Math.abs(top - boarding.rows[i]), String(width)).toBeLessThan(1));
    } else {
      expect(boarding.left).toEqual(daycare.left);
    }
  }
  // A longer owner-configured rate can wrap while its neighbor still fits.
  await page.locator('.care-rate dd').last().evaluate(el => { el.textContent = '$9,999.99 per night'; });
  for (const width of [360, 390, 480, 520, 560, 1160]) {
    await page.setViewportSize({ width, height: 840 });
    const [first, second] = await page.locator('.care-rate dd').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().top));
    expect(Math.abs(first - second), String(width)).toBeLessThan(1);
  }
});

test('Missing pages stay 404 and let guests replay the sniff before returning home', async ({ page }) => {
  const response = await page.goto('/lost-a-tennis-ball', { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
  await expect(page.locator('.site-footer .den-scene')).toHaveCount(0);
  const sniff = button(page, 'Play George’s sniffing marks');
  await expect(sniff).toBeVisible();
  expect(await names(page)).toEqual([]);
  await sniff.hover();
  await expect.poll(() => names(page)).toEqual(['guest-sniff', 'guest-sniff']);
  await expect.poll(() => page.locator('[data-scene=trail]').evaluate(el =>
    el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.mouse.down();
  await expect.poll(() => names(page)).toHaveLength(4);
  await page.mouse.up();
  await sniff.press('Space');
  await expect.poll(() => names(page)).toEqual(Array(6).fill('guest-sniff'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sniff).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to Home' }).press('Enter');
  await expect(page).toHaveURL('/');
  await expect(page.locator('#guest-photos [data-scene=gallery] img')).toBeVisible();
  await expect(page.locator('.site-footer .den-scene')).toHaveCount(0);
});

test('Before You Book stays text only and nearby artwork leaves controls usable', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const faq = page.getByRole('region', { name: 'Before You Book' });
  await expect(faq.getByRole('heading', { name: 'Before You Book' })).toBeVisible();
  await expect(faq.locator('dt')).toHaveCount(3);
  await expect(faq.locator('dd')).toHaveCount(3);
  await expect(faq.locator('img, svg, button, .den-scene')).toHaveCount(0);
  const footer = page.locator('.site-footer');
  await expect(footer.locator('.wordmark img')).toBeVisible();
  await expect(footer.locator('button, .den-scene, img:not(.brand-mark)')).toHaveCount(0);
  const links = footer.getByRole('navigation').getByRole('link');
  await expect(links).toHaveCount(3);
  for (const [i, label] of ['Contact', 'Rover', 'Nextdoor'].entries()) {
    await expect(links.nth(i)).toHaveAccessibleName(label);
  }
  const message = page.getByLabel('Your Message');
  await message.fill('Can we meet on Saturday?');
  for (const width of [320, 390, 760, 761, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(faq.locator('dt:visible, dd:visible')).toHaveCount(6);
    const layout = await page.evaluate(() => {
      const rect = (el: Element) => el.getBoundingClientRect();
      const controls = Array.from(document.querySelectorAll(
        '#contact a, #contact-message, .contact-form :is(label, p, .button), .site-footer a, .visit-questions dl'));
      const r = rect(document.querySelector('.contact-form .care-art-play')!);
      const available = r.width >= 24 && r.height >= 24 && controls.every(control => {
        const c = rect(control);
        return c.right <= r.left || c.left >= r.right || c.bottom <= r.top || c.top >= r.bottom;
      });
      const email = document.querySelector('.contact-checklist a')!;
      const dogs = rect(document.querySelector('[data-scene=peek]')!);
      const field = rect(document.querySelector('#contact-message')!);
      const centered = Math.abs(dogs.top + dogs.height / 2 - field.top - field.height / 2) < 1 && dogs.right === field.left;
      return { available, centered, unbroken: rect(email).height <= 45, overflow: document.documentElement.scrollWidth > innerWidth };
    });
    expect(layout, String(width)).toEqual({ available: true, centered: true, unbroken: true, overflow: false });
  }
  await expect(page.locator('#contact .den-scene')).toHaveCount(1);
  const peek = page.locator('[data-scene=peek] button');
  await expect(peek).toHaveAttribute('type', 'button');
  await peek.press('Enter');
  await expect.poll(() => names(page)).toEqual(['guest-flick', 'guest-flick']);
  for (const requested of [320, 80]) {
    await message.evaluate((el, height) => { el.style.height = height + 'px'; }, requested);
    const drawing = (await peek.boundingBox())!;
    const field = (await message.boundingBox())!;
    expect(field.height).toBeGreaterThanOrEqual(Math.max(requested, drawing.height) - 1);
    expect(Math.abs(drawing.y + drawing.height / 2 - field.y - field.height / 2)).toBeLessThan(1);
  }
  await expect(message).toHaveValue('Can we meet on Saturday?');
  await expect(page.getByRole('button', { name: 'Open Email Draft' })).toBeEnabled();
  await expect(page).toHaveURL('/');
});

test('Reversing Tab immediately keeps the boarding drawing visible below the header', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto('/', { waitUntil: 'networkidle' });
  const boarding = page.locator('[data-scene=boarding] button');
  await boarding.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await boarding.press('Tab');
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
  await page.keyboard.press('Shift+Tab');
  await expect(boarding).toBeFocused();
  await expect(boarding).toBeInViewport({ ratio: .99 });
  expect(await boarding.evaluate(el => el.getBoundingClientRect().top >=
    document.getElementById('site-header')!.getBoundingClientRect().bottom)).toBe(true);
});

test.describe('Touch replay', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('A tap on the exposed part of a drawing plays just once', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const boarding = page.locator('[data-scene=boarding] button');
    const header = page.locator('#site-header');
    await page.locator('[data-scene=boarding] img').evaluate(async (el: HTMLImageElement) => {
      el.loading = 'eager';
      await el.decode();
    });
    await boarding.evaluate(el => {
      const edge = document.getElementById('site-header')!.getBoundingClientRect().bottom;
      window.scrollBy({ top: el.getBoundingClientRect().top - edge + 8, behavior: 'instant' });
    });
    const box = (await boarding.boundingBox())!;
    expect(box.y).toBeLessThan((await header.boundingBox())!.height);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * .68);
    await expect.poll(() => names(page)).toEqual(Array(3).fill('guest-doze'));
    await expect(page).toHaveURL('/');
  });
});

test('Service drawings replay independently without choosing a service or moving the links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#services', { waitUntil: 'networkidle' });
  const wag = button(page, /Play George and Milo.*tail wags/);
  const doze = button(page, /Play George and Milo.*sleepy/);
  await expect(wag).toBeVisible();
  await expect(doze).toBeVisible();
  const positions = () => page.locator('.care-card a').evaluateAll(links => links.map(link => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return [x + scrollX, y + scrollY, width, height];
  }));
  const before = await positions();
  expect(await cues(page)).toEqual([]);
  await doze.press('Enter');
  await expect.poll(() => names(page)).toEqual(Array(3).fill('guest-doze'));
  await expect(doze).toBeFocused();
  expect((await cues(page)).map(c => c.delay)).toEqual([0, 135, 270]);
  await wag.click();
  await expect.poll(() => names(page)).toContain('guest-wag');
  expect((await names(page)).slice(3)).toEqual([...Array(3).fill('guest-ball'), ...Array(6).fill('guest-wag')]);
  await expect.poll(() => page.locator('.care-picture').evaluateAll(nodes =>
    nodes.flatMap(node => node.getAnimations({ subtree: true })).length)).toBe(0);
  expect(await positions()).toEqual(before);
  await expect(page).toHaveURL(/#services$/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.care-art-play')).toHaveCount(0);
  await page.getByRole('link', { name: 'Request Boarding' }).press('Enter');
  await expect(button(page, /Overnight Boarding/)).toHaveAttribute('aria-pressed', 'true');
  expect(await names(page)).toHaveLength(12);
});

test('A guest gets a single paw on a successful copy, never on manual fallback', async ({ page }) => {
  await pair(page, 'day');
  await button(page, 'Send Request').press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await page.evaluate(() => {
    let attempts = 0;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {
      if (++attempts === 1) throw new DOMException('Denied', 'NotAllowedError');
    } } });
  });
  const copy = button(page, 'Copy Message');
  const feedback = page.locator('.copy-booking-message [role=status]');
  await copy.press('Enter');
  await expect(feedback).toContainText('message is selected');
  expect(await names(page)).not.toContain('guest-stamp');
  await copy.press('Space');
  await expect(feedback).toHaveText('Message copied.');
  await expect(copy).toBeFocused();
  expect((await names(page)).filter(name => name === 'guest-stamp')).toHaveLength(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.copy-paw')).toBeHidden();
  await copy.press('Enter');
  expect((await names(page)).filter(name => name === 'guest-stamp')).toHaveLength(1);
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
  await expect(plus).toBeEnabled();
  await plus.press('Enter');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$80\.00/);
  expect(await position()).toEqual(before);
  expect((await cues(page)).filter(c => c.id === 'guest-paw').map(c => c.tag)).toEqual(['svg', 'svg', 'svg']);
  await button(page, 'Remove a Dog').press('Enter');
  await button(page, 'Remove a Dog').press('Enter');
  await expect(page.locator('.booking-paws svg')).toHaveCount(2);
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$40\.00/);
});

test('Only a directly selected paw presses in, with stationary digits and interruptible toes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.closest('.calendar-paw')) animation.pause();
      return animation;
    };
  });
  const first = day(page, 8);
  const last = day(page, 11);
  const toes = async () => (await cues(page)).filter(c => c.id === 'guest-toes');
  const held = (n: number) => day(page, n).evaluate(e => e.getAnimations({ subtree: true }).length);
  await first.click();
  const date = await first.locator('time').getAttribute('datetime');
  expect((await toes()).map(c => [c.date, c.tag, c.duration, c.delay])).toEqual([
    [date, 'g', 182, 0], [date, 'g', 182, 32],
  ]);
  expect(await held(8)).toBe(3);
  const stable = await first.evaluate(day => {
    const digit = day.querySelector('.calendar-digit')!;
    const position = () => [digit, day].map(node => node.getBoundingClientRect().toJSON());
    const before = position();
    const animations = day.getAnimations({ subtree: true });
    return [35, 80, 125].every(ms => {
      animations.forEach(a => { a.currentTime = ms; });
      return JSON.stringify(before) === JSON.stringify(position());
    });
  });
  expect(stable).toBe(true);
  await last.press('Enter');
  await expect(last).toBeFocused();
  await expect(page.locator('.calendar-digit')).toHaveText(['8', '11']);
  expect(await held(8)).toBe(0);
  expect(await held(11)).toBe(3);
  expect((await toes()).map(c => c.date)).toEqual([date, date, ...Array(2).fill(await last.locator('time').getAttribute('datetime'))]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => held(11)).toBe(0);
  await day(page, 12).press('Space');
  await expect(day(page, 12).locator('.calendar-digit')).toHaveText('12');
  expect(await toes()).toHaveLength(4);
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
  await button(page, 'Repeat Weekly').press('Enter');
  await day(page, 8).press('Enter');
  await button(page, 'One-Time').press('Enter');
  await details(page);
  await fillGuest(page);
  await page.locator('.booking-saved-details summary').press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(button(page, 'Saved for Next Time')).toBeDisabled();
  await expect(page.locator('.booking-heart')).toBeHidden();
  await button(page, 'Send Request').press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect(page.locator('.booking-paw-trail')).toBeHidden();
  expect(await cues(page)).toEqual(prior);
});

test('Weekly visits ripple in order only for newly added days in view', async ({ page }) => {
  await start(page);
  const series = async () => (await cues(page)).filter(c => c.id === 'guest-series');
  const visible = () => page.locator('.calendar-open:enabled .calendar-series-mark')
    .evaluateAll(marks => marks.map(el => el.closest('time')!.dateTime));
  await button(page, 'Repeat Weekly').press('Enter');
  expect(await series()).toEqual([]);
  await day(page, 8).press('Enter');
  await expect(page.locator('.booking-visit-list summary')).toContainText('4 visits');
  const dates = await visible();
  expect(dates.length).toBeGreaterThanOrEqual(3);
  const first = await series();
  const toes = async () => (await cues(page)).filter(c => c.id === 'guest-toes').map(c => c.date);
  expect(await toes()).toEqual([dates[0], dates[0]]);
  expect(first.map(c => c.date)).toEqual(dates);
  expect(first.map(c => c.delay)).toEqual(dates.map((_, i) => i * 28));
  expect(first.every(c => c.tag === 'span' && c.duration + c.delay <= 312)).toBe(true);
  const weekdays = page.locator('.booking-weekday-options input');
  const extra = weekdays.nth(await weekdays.first().isChecked() ? 1 : 0);
  await extra.press('Space');
  const added = (await visible()).filter(date => !dates.includes(date));
  expect(added.length).toBeGreaterThan(0);
  expect((await series()).slice(first.length).map(c => c.date)).toEqual(added);
  const prior = await series();
  await extra.press('Space');
  await button(page, 'Next Month').press('Enter');
  await button(page, 'Previous Month').press('Enter');
  expect(await visible()).toEqual(dates);
  expect(await toes()).toEqual([dates[0], dates[0]]);
  expect(await series()).toEqual(prior);
});

test('Removing a weekday leaves skipped visits unselected and still until explicitly restored', async ({ page }) => {
  await start(page);
  const skipped = day(page, 15);
  const date = await skipped.locator('time').getAttribute('datetime');
  await limit(page, date!, 1);
  await start(page);
  await button(page, 'Add a Dog').press('Enter');
  await button(page, 'Repeat Weekly').press('Enter');
  await day(page, 8).press('Enter');
  const weekdays = page.locator('.booking-weekday-options input');
  const extra = weekdays.nth(await weekdays.first().isChecked() ? 1 : 0);
  await extra.press('Space');
  await skipVisit(page, date!);
  await button(page, 'Remove a Dog').press('Enter');
  await expect(skipped).toBeEnabled();
  await expect(skipped).toHaveAttribute('aria-pressed', 'false');
  const before = (await names(page)).filter(id => id === 'guest-series');
  await extra.press('Space');
  await expect(skipped).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$60\.00/);
  expect((await names(page)).filter(id => id === 'guest-series')).toEqual(before);
  await button(page, 'Restore 1 Skipped Visit').press('Enter');
  await expect(skipped).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Continue')).toHaveAccessibleDescription(/\$80\.00/);
  expect((await names(page)).filter(id => id === 'guest-series')).toHaveLength(before.length + 1);
});

test('The request heading stays plain and still even when a selected date fills up', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const date = await day(page, 8).locator('time').getAttribute('datetime');
  await day(page, 8).press('Enter');
  await times(page);
  await limit(page, date!, 0);
  await expect(day(page, 8)).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Continue')).toBeEnabled();
  const beforeSuccess = await cues(page);
  await button(page, 'Continue').press('Enter');
  const title = page.locator('#booking-request-title');
  await expect(title).toBeFocused();
  await expect(title).toHaveAccessibleName('Request Your Stay');
  await expect(title.locator('*')).toHaveCount(0);
  expect(await cues(page)).toEqual(beforeSuccess);
  expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await fillGuest(page);
  await button(page, 'Add Another Dog').press('Enter');
  await expect(page.getByRole('textbox', { name: 'Dog Name' }).nth(1)).toBeFocused();
  await expect(title.locator('*')).toHaveCount(0);
  expect(await title.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('A heart acknowledges successful local saves and replacements only', async ({ page }) => {
  await start(page);
  await details(page);
  const hearts = async () => (await cues(page)).filter(c => c.id === 'guest-heart');
  await page.locator('.booking-saved-details summary').press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(page.getByText(/Enter a valid weight/)).toBeVisible();
  expect(await hearts()).toEqual([]);
  await fillGuest(page);
  await button(page, 'Save for Next Time').press('Enter');
  await expect(page.locator('.booking-saved-details [role=status]')).toHaveText('Choose Book Again when you return.');
  const heart = page.locator('.booking-heart svg');
  await expect(heart).toBeVisible();
  await expect(heart).toHaveCSS('opacity', '0');
  expect(await hearts()).toHaveLength(1);
  await page.getByRole('spinbutton', { name: 'Dog Weight in pounds' }).fill('13');
  await button(page, 'Replace Saved Settings').press('Enter');
  await expect(button(page, 'Saved for Next Time')).toBeDisabled();
  await button(page, 'Forget Saved Details').press('Enter');
  await expect(heart).toHaveCount(0);
  const acknowledgments = await hearts();
  expect(acknowledgments).toHaveLength(2);
  expect(acknowledgments.every(c => c.tag === 'svg' && c.ink && c.duration === 520)).toBe(true);
});

test('Mobile receipt leaves three brief prints only after a new request', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await details(page);
  await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
  await fillGuest(page);
  expect(await names(page)).not.toContain('guest-print');
  await button(page, 'Send Request').click();
  const heading = page.locator('#booking-receipt-title');
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleName('Request Received');
  await expect(heading).toHaveAccessibleDescription(/Maple is pending/);
  await expect.poll(() => names(page)).toContain('guest-letter');
  expect((await names(page)).filter(id => ['guest-seal', 'guest-letter'].includes(id)))
    .toEqual(['guest-seal', 'guest-letter']);
  await expect(page.locator('[data-ink=letter]')).toHaveCSS('pointer-events', 'none');
  const prints = heading.locator('.booking-paw-trail svg');
  await expect(prints).toHaveCount(3);
  await expect(prints.first()).toBeVisible();
  const marks = (await cues(page)).filter(c => c.id === 'guest-print');
  expect(marks.map(c => c.delay)).toEqual([0, 80, 160]);
  expect(marks.every(c => c.ink && c.duration + c.delay < 750)).toBe(true);
  await expect.poll(() => heading.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(prints.last()).toHaveCSS('opacity', '0');
  expect(await heading.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  const receiptArt = page.locator('[data-scene=delivery]');
  await receiptArt.getByRole('button').hover();
  const letters = async () => (await names(page)).filter(id => id === 'guest-letter').length;
  await expect.poll(letters).toBe(2);
  await expect.poll(() => receiptArt.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.mouse.down();
  await expect.poll(letters).toBe(3);
  await page.mouse.up();
  await expect.poll(() => receiptArt.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(await letters()).toBe(3);
  expect((await names(page)).filter(id => id === 'guest-print')).toHaveLength(3);
  await expect(heading).toHaveAccessibleDescription(/Maple is pending/);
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
  await expect(button(page, 'Send Request')).toBeEnabled();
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
