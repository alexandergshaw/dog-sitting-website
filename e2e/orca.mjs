import { chromium, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { agenda, approve, approveCare, decline, jump, pending, tab } from './admin-flow.ts';

// Only keep actual speech output from the synthetic booking. The full debug
// log (including desktop session diagnostics) stays outside uploaded artifacts.
const log = process.argv[2];
const browser = await chromium.launch({ headless: false, args: ['--force-renderer-accessibility'] });
let offset = 0;
async function speech() {
  const raw = await readFile(log, 'utf8');
  return raw.slice(offset).split('\n').filter(line => line.includes('SPEECH OUTPUT:'))
    .map(line => line.split('SPEECH OUTPUT:')[1].split(' {')[0].trim()).join('\n');
}
try {
  const page = await browser.newPage({
    baseURL: 'http://127.0.0.1:3487', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:3487/') ?
    route.continue() : route.abort());
  await page.goto('http://127.0.0.1:3487/', { waitUntil: 'networkidle' });
  await page.bringToFront();
  await wait(2000);
  offset = (await readFile(log, 'utf8')).length;
  const btn = name => page.getByRole('button', { name });
  await btn(/Doggy Daycare/).press('Enter');
  const add = btn(/^Add a Dog$/);
  await add.focus();
  await wait(1000);
  await add.press('Space');
  await wait(1200);
  await add.press('Enter');
  await wait(1200);
  const next = btn('Next Month');
  const month = page.locator('.calendar-heading h4');
  const previous = await month.innerText();
  await next.press('Enter');
  await expect(month).not.toHaveText(previous);
  // Wait for Chromium to publish the new controls to AT-SPI after the month swap.
  await wait(1200);
  const day = page.locator('.calendar-open:enabled').first();
  const dateName = await day.getAttribute('aria-label');
  expect(dateName).toMatch(/^\d{4}, \w{3}, \w{3} 1$/);
  await page.keyboard.press('Tab');
  await expect(day).toBeFocused();
  await wait(1200);
  await day.press('Enter');
  await wait(600);
  await page.locator('select[name=dropoffTime]').selectOption('08:30');
  await page.locator('select[name=pickupTime]').selectOption('17:15');
  await btn(/^Continue$/).focus();
  await wait(800);
  await btn(/^Continue$/).press('Enter');
  await expect(page.locator('#booking-request-title')).toBeFocused();
  await wait(2000);
  const weight = page.getByRole('spinbutton').first();
  for (let i = 0; i < 8 && !await weight.evaluate(el => el === document.activeElement); i++) {
    await page.keyboard.press('Tab');
    await wait(1000);
  }
  await expect(weight).toBeFocused();
  await weight.pressSequentially('12', { delay: 260 });
  // Let Orca finish announcing the weight field before moving focus again.
  await wait(1600);
  await btn('Send Request').focus();
  await wait(2000);
  // Move back to a field so the reader flushes the button's description
  // before leaving this document. Never activate the submit button.
  await page.keyboard.press('Shift+Tab');
  await wait(1000);
  // Orca buffers its debug output. Finish the interaction before validating
  // ordered speech so that a pending log write never stalls keyboard navigation.
  await page.goto('about:blank');
  await expect.poll(speech, { timeout: 10_000 }).toMatch(/Pay after approval/i);
  let transcript = await speech();
  expect(transcript).not.toMatch(/open spots?|spots? open|maximum reached|too few for|closed for online booking/i);
  for (const phrase of [
    /Add a Dog/i, /2 dogs selected/i, /3 dogs selected/i, new RegExp(dateName.replaceAll(', ', ',?\\s+'), 'i'),
    /Request Your Stay/i, /Pickup 5:15 PM/i, /Estimated total \$60\.00/i,
    /Text Us/i, /Saved Details/i, /Dog Name/i, /Dog Weight in pounds/i,
    /Maximum 20 pounds/i, /Pay after approval/i,
  ]) {
    expect(transcript).toMatch(phrase);
    const hit = transcript.match(phrase);
    transcript = transcript.slice(hit.index + hit[0].length);
  }
  console.log('Orca announced count, requested date, times, estimate, weight and payment without capacity.');

  // Start over with one synthetic weekly request and use the real sign-in
  // form. Only match announcements recorded after opening the booking queue.
  const booking = await pending(page, 'weekly');
  await wait(1200);
  const adminOffset = (await speech()).length;
  await page.getByLabel(/Personal Note/).focus();
  await wait(700);
  await page.keyboard.press('Tab');
  await expect(approve(page)).toBeFocused();
  await wait(1000);
  await page.keyboard.press('Tab');
  await expect(decline(page)).toBeFocused();
  await wait(1000);
  await approveCare(page);
  await tab(page, 'Calendar');
  const visit = booking.visits[1];
  await jump(page, visit);
  await wait(1200);
  const summary = agenda(page, visit).getByText('Manage Visit for Maple', { exact: true });
  await summary.focus();
  await wait(1000);
  await summary.press('Enter');
  await wait(800);
  await btn('Reschedule This Visit').focus();
  await wait(1000);
  await page.keyboard.press('Tab');
  await wait(1000);
  await page.keyboard.press('Enter');
  await wait(1000);
  await btn('Confirm Skip').focus();
  await wait(1200);
  await page.keyboard.press('Shift+Tab');
  await wait(1000);
  await page.goto('about:blank');
  await expect.poll(async () => (await speech()).slice(adminOffset), { timeout: 10_000 }).toMatch(
    /Approve Booking.*Send Confirmation.*Decline.*Email Customer.*Manage Visit for Maple.*Reschedule This Visit.*Skip This Visit.*Confirm Skip/is,
  );
  console.log('Orca announced both booking decisions and the individual reschedule and skip controls.');
} finally {
  await browser.close();
  await writeFile('test-results/orca/speech.txt', await speech());
}
