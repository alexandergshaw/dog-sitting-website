import { expect, start, test } from './flow';

for (const width of [320, 390, 430, 768, 1024, 1440, 1920]) {
  test('Service controls and counter at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 });
    await start(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(252, 246, 236)');
    await expect(page.locator('.hero h1')).toHaveCSS('color', 'rgb(62, 41, 29)');
    await expect(page.locator('.site-nav .nav-booking')).toHaveCSS('background-color', 'rgb(150, 71, 31)');
    await expect(page.locator('.availability-band')).toHaveCSS('background-color', 'rgb(241, 223, 197)');
    await expect(page.locator('.availability-calendar')).toHaveCSS('background-color', 'rgb(255, 252, 246)');
    const about = page.locator('#about');
    await expect(about.getByRole('heading', { name: 'Your Sitters' })).toBeVisible();
    await expect(about.locator('#meet-title + p')).toContainText('Alex and Sarah');
    const residents = about.getByRole('region', { name: 'Our Dogs' });
    await expect(residents.getByRole('heading', { name: 'Our Dogs' })).toBeVisible();
    await expect(residents.locator('figcaption strong')).toHaveText(['George', 'Milo']);
    await expect(residents.locator('.dog-photo img')).toHaveCount(2);
    await expect(residents.locator('.dog-photo img[alt=""]')).toHaveCount(0);
    await expect(residents.locator('.den-scene img[alt=""]')).toHaveCount(2);
    const welcome = page.locator('.calendar-welcome');
    await expect(welcome).toHaveAttribute('alt', '');
    await expect(welcome).toHaveCSS('pointer-events', 'none');
    const paws = (await welcome.boundingBox())!;
    const heading = (await page.locator('.booking-care-heading').boundingBox())!;
    expect(paws.y + paws.height).toBeLessThan(heading.y);
    for (const service of ['daycare', 'boarding']) {
      const card = page.locator('.care-card').filter({ has: page.locator('a[href="#availability-' + service + '"]') });
      const art = card.locator('img');
      await expect(art).toHaveAttribute('src', '/illustrations/' + service + '.webp');
      await expect(art).toHaveAttribute('alt', '');
      await expect(art).toHaveCSS('pointer-events', 'none');
      await art.evaluate((image: HTMLImageElement) => {
        image.loading = 'eager';
        return image.decode();
      });
    }
    const controls = page.locator('.booking-preferences');
    const bounds = await controls.evaluate(container => {
      const rect = (selector: string) => {
        const el = container.querySelector(selector)!;
        const { left, right } = el.getBoundingClientRect();
        return [left, right];
      };
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        daycare: rect('.booking-service-options button:first-child'), frequency: rect('.booking-frequency'),
        boarding: rect('.booking-service-options button:last-child'), counter: rect('.booking-dog-controls'),
      };
    });
    expect(bounds.overflow).toBeLessThanOrEqual(0);
    expect(bounds.counter).toEqual(bounds.boarding);
    expect(bounds.frequency).toEqual(bounds.daycare);
    // The dogs sit on the fields without changing their names or tap targets.
    const handoffs = page.locator('.booking-handoffs');
    const milo = handoffs.locator('.picker-milo');
    const george = handoffs.locator('.picker-george');
    const nearPaws = handoffs.locator('.picker-paws');
    for (const art of [milo, george, nearPaws]) {
      await expect(art).toBeVisible();
      await expect(art).toHaveAttribute('alt', '');
      await expect(art).toHaveCSS('pointer-events', 'none');
      await art.evaluate((image: HTMLImageElement) => image.decode());
    }
    await expect(george).toHaveCSS('z-index', '-1');
    await expect(nearPaws).toHaveCSS('z-index', '1');
    expect(await nearPaws.boundingBox()).toEqual(await george.boundingBox());
    const time = handoffs.getByLabel('Drop-Off Time');
    const date = handoffs.getByLabel('Last Day');
    for (const [art, field] of [[milo, time], [george, date]]) {
      const dog = (await art.boundingBox())!;
      const picker = (await field.boundingBox())!;
      expect(dog.x + dog.width / 2).toBeGreaterThan(picker.x + picker.width / 2);
      expect(dog.x + dog.width).toBeLessThanOrEqual(picker.x + picker.width);
      expect(dog.y + dog.height - picker.y).toBeGreaterThan(3);
      expect(dog.y + dog.height - picker.y).toBeLessThan(5);
    }
    expect((await date.boundingBox())!.y).toBeGreaterThan((await time.boundingBox())!.y);
    // Native font rasterization differs by OS. Linux is the required reference.
    if (process.platform === 'linux') {
      await expect(controls).toHaveScreenshot('controls-' + width + '.png', {
        animations: 'disabled', maxDiffPixelRatio: 0.002, threshold: 0.2,
      });
    }

    // Owner colors apply to the page, while the booking card stays light.
    await page.evaluate(() => {
      document.body.dataset.customBackground = '';
      document.body.style.setProperty('--owner-background', '#172435');
      document.body.style.setProperty('--owner-ink', '#fff');
    });
    await page.locator('.calendar-open:enabled').first().press('Enter');
    await expect(page.locator('.hero h1')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.getByRole('button', { name: 'Clear Dates' })).toHaveCSS('color', 'rgb(150, 71, 31)');
  });
}
