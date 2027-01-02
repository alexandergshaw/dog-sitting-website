import type { Page } from '@playwright/test';
import { button, day, expect, limit, test, times } from './flow';
import { addDog, calendar, choose, dogs, limited, pair, price, receipt, requestStay, send, series, skipVisit } from './customer-flow';

async function capture(page: Page, name: string) {
  const target = page.locator('#availability');
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => target.locator('img').evaluateAll(images =>
    images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const focusGaps = await target.locator('.booking-visit-list[open] > summary').evaluateAll(summaries =>
    summaries.map(summary => summary.nextElementSibling!.getBoundingClientRect().top - summary.getBoundingClientRect().bottom));
  for (const gap of focusGaps) expect(gap).toBeGreaterThanOrEqual(4);
  const clipped = await target.locator('textarea[readonly]:visible').evaluateAll(fields =>
    fields.some(field => field.scrollHeight > field.clientHeight + 1 || field.scrollWidth > field.clientWidth + 1));
  expect(clipped).toBe(false);
  const width = page.viewportSize()!.width;
  // The page header floats above tall locator captures. Exclude only that
  // unrelated overlay, retaining all of the booking section and its gutters.
  if (process.platform === 'linux') {
    const header = page.locator('#site-header');
    const visibility = await header.evaluate(node => {
      const previous = node.style.visibility;
      node.style.visibility = 'hidden';
      return previous;
    });
    try {
      await expect(header).toHaveCSS('visibility', 'hidden');
      await expect(target).toHaveScreenshot(name + '-' + width + '.png', {
        animations: 'disabled', caret: 'hide', scale: 'css', threshold: 0.2, maxDiffPixels: 80,
      });
    } finally {
      await header.evaluate((node, value) => { node.style.visibility = value; }, visibility);
    }
  }
}

async function saveProfiles(page: Page) {
  await page.locator('.booking-saved-details summary').press('Enter');
  await button(page, 'Save for Next Time').press('Enter');
  await expect(page.getByText('Choose Book Again when you return.')).toBeVisible();
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe('Customer at ' + viewport.width, () => {
    test.use({ viewport });

    test('Choose care without revealing which dates are full', async ({ page }) => {
      await calendar(page);
      await expect(button(page, 'Continue')).toBeDisabled();
      await expect(day(page, 1)).toHaveAccessibleName('2035, Tue, May 1');
      await expect(page.locator('.calendar-day small')).toHaveCount(0);
      await capture(page, 'choose-care');
    });

    test('One-time daycare with times and estimate', async ({ page }) => {
      await choose(page, 'day');
      await expect(day(page, 11)).toHaveAttribute('aria-pressed', 'true');
      await expect(price(page)).toContainText('$20.00');
      await capture(page, 'daycare');
    });

    test('Daycare range crossing a weekend with three dogs', async ({ page }) => {
      await choose(page, 'day', 3);
      await day(page, 14).press('Enter');
      await expect(page.locator('[data-range-position]')).toHaveCount(4);
      await expect(page.locator('.calendar-paw')).toHaveCount(2);
      const widths = await page.locator('[data-range-position=inside]').evaluateAll(days => days.map(day =>
        Math.abs(parseFloat(getComputedStyle(day, '::before').width) - day.getBoundingClientRect().width)));
      expect(widths).toHaveLength(2);
      expect(widths.every(difference => difference < 1)).toBe(true);
      await expect(button(page, 'Add a Dog')).toBeEnabled();
      await expect(price(page)).toContainText('$240.00');
      await capture(page, 'daycare-range');
    });

    test('Overnight boarding counts nights through pickup', async ({ page }) => {
      await choose(page, 'boarding', 2);
      await expect(day(page, 14)).toHaveAttribute('data-range-position', 'end');
      await expect(price(page)).toContainText('3 nights');
      await expect(price(page)).toContainText('$120.00');
      await capture(page, 'boarding');
    });

    test('Time validation at pickup before continuing', async ({ page }) => {
      await choose(page, 'day');
      await page.getByLabel('Pickup Time').selectOption('08:00');
      await button(page, 'Continue').press('Enter');
      await expect(page.getByLabel('Pickup Time')).toBeFocused();
      await expect(page.locator('#booking-time-error')).toContainText('after drop-off');
      await capture(page, 'time-error');
    });

    test('Repeat weekly on two weekdays with expanded dates', async ({ page }) => {
      await choose(page, 'weekly', 2);
      await series(page).press('Enter');
      await expect(page.locator('[data-series-visit]')).toHaveCount(8);
      await expect(price(page)).toContainText('$320.00');
      await capture(page, 'weekly');
    });

    for (const skip of [false, true]) {
      test(skip ? 'Weekly dates after skipping a visit' : 'Weekly request keeps all dates despite private conflicts', async ({ page }) => {
        await limit(page, limited, 1);
        await choose(page, 'weekly', 2);
        await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'true');
        await expect(day(page, 15)).toHaveAccessibleName('2035, Tue, May 15, visit 5 of 8 in your weekly series');
        await expect(button(page, 'Continue')).toBeEnabled();
        await expect(price(page)).toContainText('$320.00');
        if (skip) {
          await skipVisit(page, limited);
          await expect(button(page, 'Restore 1 Skipped Visit')).toBeVisible();
          await expect(day(page, 15)).toHaveAttribute('aria-pressed', 'false');
          await expect(button(page, 'Continue')).toBeEnabled();
          await expect(series(page)).toContainText('7 visits');
          await expect(price(page)).toContainText('$280.00');
        }
        await capture(page, skip ? 'weekly-skip' : 'weekly-conflict');
      });
    }

    test('Never Ends with eight weeks of visits and weekly pricing', async ({ page }) => {
      await choose(page, 'ongoing', 2);
      await series(page).press('Enter');
      await expect(page.getByLabel('Repeats Through')).toHaveCount(0);
      await expect(button(page, 'Continue')).toHaveAccessibleDescription(/per week.*\$80\.00/);
      await capture(page, 'never-ends');
    });

    test('Request Your Stay defaults to text with one empty profile', async ({ page }) => {
      await requestStay(page);
      await expect(page.locator('.booking-channel')).toHaveCount(4);
      await expect(page.locator('.booking-channel-icon')).toHaveCount(3);
      await expect(send(page)).toHaveAccessibleDescription(/\$20\.00/);
      await capture(page, 'request-start');
    });

    test('Ongoing daycare adds a second dog in place', async ({ page }) => {
      await pair(page, 'ongoing');
      await series(page).press('Enter');
      await expect(series(page)).toHaveText('First Eight Weeks');
      await expect(send(page)).toHaveAccessibleDescription(/per week.*\$80\.00/);
      await capture(page, 'request-text');
    });

    test('Three dogs with weekly summary and anonymous preset', async ({ page }) => {
      await pair(page, 'weekly');
      await addDog(page, 2);
      await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
      await series(page).press('Enter');
      await saveProfiles(page);
      await expect(button(page, 'Add Another Dog')).toBeEnabled();
      await expect(price(page)).toContainText('$480.00');
      await capture(page, 'request-email');
    });

    test('Returning customer can choose saved dogs without contact details', async ({ page }) => {
      await pair(page, 'day');
      await saveProfiles(page);
      await requestStay(page, 'day', 2);
      await page.getByRole('radio', { name: 'Request by Email' }).press('Space');
      await page.locator('.booking-saved-details summary').press('Enter');
      await expect(page.locator('.booking-saved-dogs input:checked')).toHaveCount(2);
      await capture(page, 'saved-dogs');
      await button(page, 'Use Saved Details').press('Enter');
      await expect(page.locator('.booking-dog-heading strong')).toHaveText(['Dog 1', 'Dog 2']);
      await expect(page.locator('[name=email]')).toHaveValue('');
    });

    for (const screen of ['calendar', 'details'] as const) {
      test('Book Again with two dogs · ' + screen, async ({ page }) => {
        await pair(page, 'day');
        await saveProfiles(page);
        await calendar(page);
        await button(page, 'Book Again').press('Enter');
        await expect(button(page, 'Book Again')).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('.booking-paws svg')).toHaveCount(2);
        await day(page, 22).press('Enter');
        await expect(price(page)).toContainText('$40.00');
        if (screen === 'details') {
          await times(page);
          await button(page, 'Continue').press('Enter');
          await expect(page.locator('#booking-request-title')).toBeFocused();
          await expect(dogs(page).first().getByRole('spinbutton')).toHaveValue('14');
          await expect(dogs(page).last().getByRole('spinbutton')).toHaveValue('9');
          await expect(page.locator('[name=dogName]')).toHaveValue('');
        }
        await capture(page, 'rebook-' + screen);
      });
    }

    test('Remove the middle dog and preserve both other profiles', async ({ page }) => {
      await pair(page, 'day');
      await addDog(page, 2);
      await button(page, /Remove Piper/).press('Enter');
      await expect(page.locator('.booking-dog-heading strong')).toHaveText(['Maple', 'Louie']);
      await expect(button(page, 'Add Another Dog')).toBeEnabled();
      await expect(price(page)).toContainText('$40.00');
      await capture(page, 'remove-dog');
    });

    test('Adding another dog updates the request even when capacity falls', async ({ page }) => {
      await pair(page, 'weekly');
      await limit(page, limited, 1);
      await button(page, 'Add Another Dog').press('Enter');
      await expect(page.locator('.booking-request')).not.toContainText(/spots?|full|capacity/i);
      await expect(dogs(page)).toHaveCount(3);
      await expect(dogs(page).last().getByLabel('Dog Name')).toBeFocused();
      await expect(send(page)).toBeEnabled();
      await expect(price(page)).toContainText('$480.00');
      await capture(page, 'capacity-changed');
    });

    test('Edit dates and return with two dog profiles and revised total', async ({ page }) => {
      await pair(page, 'day');
      await button(page, 'Edit Dates & Times').press('Enter');
      await page.getByLabel('Last Day', { exact: true }).fill('2035-05-13');
      await times(page);
      await button(page, 'Continue').press('Enter');
      await expect(page.locator('.booking-dog-heading strong')).toHaveText(['Maple', 'Piper']);
      await expect(send(page)).toHaveAccessibleDescription(/\$120\.00/);
      await capture(page, 'edited-dates');
    });

    test('Nextdoor request keeps the boarding estimate visible', async ({ page }) => {
      await pair(page, 'boarding');
      await page.getByRole('radio', { name: 'Message on Nextdoor' }).press('Space');
      await expect(price(page)).toContainText('$120.00');
      await expect(page.locator('.booking-channel-note')).toContainText('Nextdoor');
      await capture(page, 'request-nextdoor');
    });

    test('Rover message preview for a series without local submission', async ({ page }) => {
      await pair(page, 'ongoing');
      await page.getByRole('radio', { name: 'Message on Rover' }).press('Space');
      await page.getByText('Preview Message', { exact: true }).press('Enter');
      await expect(page.getByLabel('Message to Copy')).toHaveValue(/no end date[\s\S]*Dogs: 2/);
      await expect(price(page)).toHaveCount(0);
      await expect(button(page, 'Copy Details and Open Rover')).toBeEnabled();
      expect((await (await page.request.get('/_fixture')).json()).queue).toHaveLength(0);
      await capture(page, 'request-rover');
    });

    test('Set times on Rover directly from the calendar', async ({ page }) => {
      await calendar(page);
      await day(page, 11).press('Enter');
      await button(page, 'Set Times on Rover').press('Enter');
      await expect(page.getByRole('radio', { name: 'Message on Rover' })).toBeChecked();
      await expect(page.locator('.booking-summary')).toContainText('Set times on Rover');
      await expect(dogs(page)).toHaveCount(0);
      await capture(page, 'rover-times');
    });

    for (const channel of ['text', 'website', 'nextdoor'] as const) {
      test('Pending receipt and follow-up via ' + channel, async ({ page }) => {
        await receipt(page, channel);
        await expect(button(page, 'Request Another Booking')).toBeVisible();
        await capture(page, 'receipt-' + (channel === 'website' ? 'email' : channel));
      });
    }
  });
}
