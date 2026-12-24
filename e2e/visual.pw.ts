import { expect, start, test } from './flow';

for (const width of [320, 390, 430, 768, 1024, 1440, 1920]) {
  test('Service controls and counter at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 });
    await start(page);
    await page.evaluate(() => document.fonts.ready);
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
    // Native font rasterization differs by OS. Linux is the required reference.
    if (process.platform === 'linux') {
      await expect(controls).toHaveScreenshot('controls-' + width + '.png', {
        animations: 'disabled', maxDiffPixelRatio: 0.002, threshold: 0.2,
      });
    }
  });
}
