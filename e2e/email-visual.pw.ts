import type { Page } from '@playwright/test';
import { approveCare, decline, readState, signIn, tab } from './admin-flow';
import { addDog, choose, send, type Care } from './customer-flow';
import { button, expect, fillGuest, test } from './flow';

const origin = 'https://omahadogden.com';
const logo = '/omaha-dog-den-logo-transparent.png';
const photo = '/email/george-and-milo.jpg';
const milo = '/email/milo.png';
const calendarIcon = '/email/google-calendar.png';
const venmoIcon = '/email/venmo-white.png';
const note = 'Please bring a leash & a favorite toy.\nWe’ll have water ready!';
const fixedReference = 'ODD-A1500001CED0';
const totals = { day: '20.00', boarding: '120.00', weekly: '320.00', ongoing: '40.00' };
type Decision = 'confirmed' | 'free' | 'quote' | 'updated' | 'declined' | 'cancelled';
type Envelope = Awaited<ReturnType<typeof readState>>['mail'][number];

// Exercise the public form and real admin actions. Only the loopback provider
// captures the outgoing messages. Never import or rebuild the email templates.
async function request(page: Page, care: Care) {
  await choose(page, care);
  // The calendar double supports one recurring weekday for an open-ended stay.
  if (care === 'ongoing') await page.getByRole('checkbox', { name: 'Thursday' }).uncheck();
  await button(page, 'Continue').press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  if (care !== 'ongoing') {
    const channel = care === 'boarding' ? 'Message on Nextdoor' : 'Request by Email';
    await page.getByRole('radio', { name: channel }).press('Space');
  }
  await fillGuest(page);
  if (care !== 'day') await addDog(page, 1);
  if (care === 'ongoing') await page.locator('[name=customerPhone]').fill('4025550143');
  await send(page).press('Enter');
  await expect(page.locator('#booking-receipt-title')).toBeFocused();
  await expect.poll(async () => (await readState(page)).mail.length).toBe(1);
  const { queue, mail, writes } = await readState(page);
  expect(writes).toEqual([]);
  expect(queue).toHaveLength(1);
  expect(queue[0].status).toBe('pending');
  expect(mail[0]).toMatchObject({
    to: 'owner@example.invalid', replyTo: 'guest@example.invalid', calendar: false,
    subject: expect.stringMatching(/^New Booking Request/),
  });
  return { booking: queue[0], notice: mail[0] };
}

async function decide(page: Page, decision: Decision, amount: string) {
  await signIn(page);
  await tab(page, 'Bookings');
  if (decision === 'declined') {
    await page.getByLabel(/Personal Note/).fill('Please check next week.');
    await decline(page).press('Enter');
    await expect(page.getByRole('status')).toContainText('Booking request declined');
  } else {
    await page.getByLabel(/Personal Note/).fill(note);
    await page.locator('[name=paymentTotal]').fill(amount);
    await approveCare(page);
    if (decision === 'updated' || decision === 'cancelled') {
      await page.getByText('Manage Booking', { exact: true }).press('Enter');
      if (decision === 'updated') {
        await page.locator('[name=dropoffTime]').fill('09:15');
        await page.locator('[name=pickupTime]').fill('16:45');
        await button(page, 'Save Handoff Times').press('Enter');
        await expect(page.getByRole('status')).toContainText('windows updated');
      } else {
        await button(page, 'Cancel Booking').press('Enter');
        await expect(page.getByRole('status')).toContainText('Booking cancelled');
      }
    }
  }
  const { queue, mail } = await readState(page);
  expect(mail).toHaveLength(decision === 'updated' || decision === 'cancelled' ? 3 : 2);
  const status = decision === 'cancelled' || decision === 'declined' ? decision : 'approved';
  expect(queue[0].status).toBe(status);
  const last = mail.at(-1)!;
  const titles: Partial<Record<Decision, string>> = {
    declined: 'Booking Request Declined', cancelled: 'Booking Cancelled', updated: 'Booking Updated',
  };
  expect(last.subject.split(' · ')[0]).toBe(titles[decision] ?? 'Booking Confirmed');
  expect(last).toMatchObject({ to: 'guest@example.invalid', calendar: status === 'approved' });
  return last;
}

// Use a fresh document without the app shell, CSS, scripts or any external
// network access. Resolve only the exact first-party images in this message.
async function render(page: Page, mail: Envelope, id: string, images: string[], checkedAt?: number) {
  const reference = 'ODD-' + id.replaceAll('-', '').slice(0, 12).toUpperCase();
  expect(mail.text).toContain(reference);
  expect(mail.html).toContain(reference);
  let body = mail.html!.replaceAll(reference, fixedReference);
  if (mail.to === 'owner@example.invalid') {
    expect(checkedAt).toEqual(expect.any(Number));
    const stamp = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(checkedAt);
    expect(body).toContain('Checked ' + stamp + ' Omaha time');
    body = body.replace('Checked ' + stamp, 'Checked May 1, 7:45 AM');
  }
  const email = await page.context().newPage();
  const unexpected: string[] = [];
  const url = 'http://127.0.0.1:3487/_captured-email';
  await email.route('**/*', route => {
    const req = route.request();
    if (req.url() === url && req.resourceType() === 'document') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body,
        headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src " + origin } });
    }
    const path = images.find(asset => req.url() === origin + asset);
    if (path && req.resourceType() === 'image' && req.method() === 'GET') {
      return route.fulfill({ path: 'public' + path });
    }
    unexpected.push(req.resourceType());
    return route.abort();
  });
  await email.goto(url);
  expect(unexpected).toEqual([]);
  expect(await email.locator('img').evaluateAll(nodes => nodes.map(node => node.getAttribute('src'))))
    .toEqual(images.map(asset => origin + asset));
  await email.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, image => image.decode()));
  });
  await expect(email.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(email.locator('body')).toContainText(fixedReference);
  return email;
}

async function capture(email: Page, name: string) {
  const width = email.viewportSize()!.width;
  await expect(email.locator('body')).toHaveCSS('background-color', 'rgb(252, 246, 236)');
  const card = email.locator('body > table table').first();
  await expect(card).toHaveCSS('background-color', 'rgb(255, 252, 246)');
  await expect(card).toHaveCSS('color', 'rgb(62, 41, 29)');
  const layout = await email.evaluate(() => {
    const card = document.querySelector('body > table table')!.getBoundingClientRect();
    const bounds = [...document.querySelectorAll('a,img')].map(node => node.getBoundingClientRect());
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      offset: Math.abs(card.left - (innerWidth - card.right)),
      outside: bounds.some(b => b.width <= 0 || b.height <= 0 || b.left < card.left - 1 || b.right > card.right + 1),
    };
  });
  expect(layout.overflow).toBeLessThanOrEqual(0);
  expect(layout.offset).toBeLessThanOrEqual(1);
  expect(layout.outside).toBe(false);
  if (process.platform === 'linux') {
    await expect(email.locator('body > table')).toHaveScreenshot(name + '-' + width + '.png', {
      animations: 'disabled', scale: 'css', threshold: 0.2, maxDiffPixels: 80,
    });
  }
}

async function owner(page: Page, care: Care) {
  const { booking, notice } = await request(page, care);
  const email = await render(page, notice, booking.id, [logo], booking.requestEmail?.availability?.checkedAt);
  const body = email.locator('body');
  const pair = care !== 'day';
  await expect(email.getByRole('heading', { level: 1 })).toHaveText('Booking Request for ' + (pair ? 'Maple and Piper' : 'Maple'));
  await expect(body).toContainText('Requested by ' + (care === 'boarding' ? 'Nextdoor' : care === 'ongoing' ? 'Text' : 'Email'));
  await expect(body).toContainText(pair ? 'Availability for 2 Dogs' : 'Availability for 1 Dog');
  await expect(body).toContainText('Maple · 14 lb · Crate-trained');
  if (pair) await expect(body).toContainText('Piper · 9 lb · Crate training: No');
  await expect(body).toContainText(/Drop-off.*8:00.*9:00.*Pickup.*4:45.*5:45/);
  await expect(email.getByText(/spots open · Fits/)).toHaveCount(booking.visits?.length ?? 1);
  await expect(email.getByRole('link')).toHaveAccessibleName('Review Request and Live Availability');
  await expect(email.getByRole('link')).toHaveAttribute('href', origin + '/admin?section=bookings&request=' + booking.id);
  await capture(email, 'admin-' + care);
}

async function guest(page: Page, care: Care, decision: Decision) {
  const { booking } = await request(page, care);
  const amount = decision === 'free' ? '0.00' : decision === 'quote' ? '' : totals[care];
  const message = await decide(page, decision, amount);
  const approved = decision !== 'declined' && decision !== 'cancelled';
  const pay = approved && decision === 'confirmed';
  const welcome = approved && decision !== 'updated';
  const images = [logo, ...(welcome ? [milo] : []), ...(approved ? [photo, calendarIcon] : []), ...(pay ? [venmoIcon] : [])];
  const email = await render(page, message, booking.id, images);
  const body = email.locator('body');
  const links = email.getByRole('link');
  if (approved) {
    const title = decision === 'updated' ? 'Booking Updated for Maple' :
      care === 'day' ? 'See You Soon, Maple!' : 'See You Soon, Maple and Piper!';
    await expect(email.getByRole('heading', { level: 1 })).toHaveText(title);
    const handoffs = email.getByRole('group', { name: 'Drop-off and Pickup' });
    if (care !== 'boarding') {
      const lines = await handoffs.getByText('Daycare', { exact: true }).evaluate(cell => {
        const label = document.createRange();
        label.selectNodeContents(cell);
        return label.getClientRects().length;
      });
      expect(lines, 'Keep the service name on one line beside the dates').toBe(1);
    }
    await expect(handoffs.locator('strong')).toHaveText(decision === 'updated' ? ['9:15 AM', '4:45 PM'] : ['8:30 AM', '5:15 PM']);
    await expect(body).not.toContainText(/window|Omaha time/i);
    const label = care === 'ongoing' ? 'Add Weekly Schedule to Calendar' :
      care === 'weekly' ? 'Add All Visits to Calendar' : 'Add to Calendar';
    const link = handoffs.getByRole('link', { name: label });
    const calendar = new URL((await link.getAttribute('href'))!);
    expect(calendar.origin + calendar.pathname).toBe(origin + '/api/booking-calendar/' + booking.id);
    expect(calendar.searchParams.get('key')).toMatch(/^[\w-]{43}$/);
    await expect(links).toHaveCount(pay ? 2 : 1);
    if (decision !== 'updated') await expect(body).toContainText('Please bring a leash & a favorite toy.');
    if (pay) {
      const total = care === 'ongoing' ? 'Weekly Total' : 'Booking Total';
      await expect(email.getByRole('group', { name: total + ' · $' + amount })).toBeVisible();
      await expect(email.getByRole('link', { name: 'Pay with Venmo' })).toHaveAttribute('href',
        'https://venmo.com/u/omahadogden?txn=pay&amount=' + amount + '&note=Omaha%20Dog%20Den');
    } else if (decision === 'free') await expect(body).toContainText('No payment is due.');
    else if (decision === 'quote') await expect(body).toContainText('final total and payment');
    else await expect(body).toContainText('replace them with the updated times');
  } else if (decision === 'declined') {
    await expect(body).toContainText('Please check next week.');
    await expect(links).toHaveAccessibleName('Check Other Dates');
    await expect(links).toHaveAttribute('href', origin + '/#availability');
  } else {
    await expect(body).toContainText('remove those events');
    await expect(links).toHaveCount(0);
  }
  await capture(email, 'guest-' + (decision === 'confirmed' ? care : decision));
  if (welcome) {
    const pose = email.locator('img[src$="/email/milo.png"]');
    await expect(pose).toHaveAttribute('alt', '');
    const dog = (await pose.boundingBox())!;
    const deck = (await email.getByAltText('George and Milo relaxing on the deck').boundingBox())!;
    expect(dog.x).toBeGreaterThan(deck.x + deck.width / 2);
    expect(dog.y + dog.height).toBeGreaterThan(deck.y);
    // Simulate a mail client that strips transforms, then one with images off.
    await pose.evaluate(node => { node.style.transform = 'none'; });
    const still = (await pose.boundingBox())!;
    expect(still.y + still.height).toBeLessThanOrEqual(deck.y + 1);
    await email.addStyleTag({ content: 'img { display: none !important }' });
    await expect(body).toContainText('Omaha Dog Den');
    await expect(email.getByRole('group', { name: 'Drop-off and Pickup' }).locator('strong')).toHaveText(['8:30 AM', '5:15 PM']);
    await expect(links.first()).toBeVisible();
    if (pay) await expect(email.getByRole('link', { name: 'Pay with Venmo' })).toBeVisible();
  }
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe('Booking mail at ' + viewport.width, () => {
    test.use({ viewport });
    for (const care of ['day', 'boarding', 'weekly', 'ongoing'] as const) {
      test('Admin request · ' + care, async ({ page }) => owner(page, care));
      test('Customer confirmation · ' + care, async ({ page }) => guest(page, care, 'confirmed'));
    }
    for (const decision of ['free', 'quote', 'declined', 'updated', 'cancelled'] as const) {
      test('Customer · ' + decision, async ({ page }) => guest(page, 'day', decision));
    }
  });
}
