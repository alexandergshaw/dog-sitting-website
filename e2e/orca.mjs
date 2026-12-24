import { chromium, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

// Only keep actual speech output from the synthetic booking. The full debug
// log (including desktop session diagnostics) stays outside uploaded artifacts.
const log = process.argv[2];
const browser = await chromium.launch({ headless: false, args: ['--force-renderer-accessibility'] });
let offset = 0;
let step = 0;
async function speech() {
  const raw = await readFile(log, 'utf8');
  return raw.slice(offset).split('\n').filter(line => line.includes('SPEECH OUTPUT:'))
    .map(line => line.split('SPEECH OUTPUT:')[1].split(' {')[0].trim()).join('\n');
}
async function mark() {
  step = (await speech()).length;
}
async function hear(pattern) {
  await expect.poll(async () => (await speech()).slice(step), { timeout: 20_000, intervals: [300, 500, 1000] }).toMatch(pattern);
}
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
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
  await hear(/Add a Dog/i);
  await mark();
  await add.press('Space');
  await hear(/2 dogs selected/i);
  await mark();
  await add.press('Enter');
  await hear(/Maximum reached/i);
  await mark();
  const next = btn('Next Month');
  const month = page.locator('.calendar-heading h4');
  const previous = await month.innerText();
  await next.press('Enter');
  await expect(month).not.toHaveText(previous);
  // Wait for Chromium to publish the new controls to AT-SPI after the month swap.
  await wait(1200);
  const day = page.locator('.calendar-open:enabled').first();
  await page.keyboard.press('Tab');
  await expect(day).toBeFocused();
  await hear(/3 open spots/i);
  await day.press('Enter');
  await wait(600);
  await page.locator('select[name=dropoffTime]').selectOption('08:30');
  await page.locator('select[name=pickupTime]').selectOption('17:15');
  await mark();
  await btn(/^Continue$/).focus();
  await wait(800);
  await btn(/^Continue$/).press('Enter');
  await hear(/Request Your Stay/i);
  await hear(/Pickup 5:15 PM/i);
  await hear(/Estimated total \$60\.00/i);
  await wait(1200);
  for (const label of [/Text Us/i, /Saved Details/i, /Dog Name/i, /Dog Weight in pounds/i]) {
    await mark();
    await page.keyboard.press('Tab');
    await hear(label);
    await wait(600);
  }
  await expect(page.getByRole('spinbutton').first()).toBeFocused();
  await hear(/Maximum 20 pounds/i);
  await mark();
  await btn('Send Booking Request').focus();
  await hear(/Pay after approval/i);
  console.log('Orca announced count, cap, date availability, times, estimate, weight and payment.');
} finally {
  await browser.close();
  await writeFile('test-results/orca/speech.txt', await speech());
}
