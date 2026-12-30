import { expect, type Page } from '@playwright/test';

// Check both the rendered calendar and the serialized page props. Removing
// a label must not leave private occupancy visible to assistive technology
// or in the initial Next payload.
export async function expectRequestCalendar(page: Page) {
  const form = page.locator('.booking-date-form');
  await expect(form).toBeVisible();
  await expect(form.locator('[data-availability], [data-conflict], .calendar-day small')).toHaveCount(0);
  await expect(form.locator('button.calendar-open:disabled, button.calendar-open[aria-disabled=true]')).toHaveCount(0);
  await expect(form).not.toContainText(/\b(open spots?|spots? open|capacity|full|closed|no dates fit|checking availability)\b/i);
  const labels = await form.locator('button.calendar-open').evaluateAll(days => days.map(d => d.getAttribute('aria-label')));
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) expect(label).toMatch(/^\d{4}, \w{3}, \w{3} \d{1,2}$/);
  const html = (await page.content()).replaceAll('\\"', '"');
  expect(html.match(/"(?:slots|dogLimit|canRequest|limits|openings)"\s*:/g)).toBeNull();
}
