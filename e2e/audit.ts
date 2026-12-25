import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { expect, test } from './flow';

export async function audit(page: Page, state: string) {
  // App Router streams the title separately from the section's content.
  await expect(page).toHaveTitle(/Omaha Dog Den/);
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const report = await new AxeBuilder({ page }).withTags([
    'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa',
  ]).analyze();
  expect(report.passes.length, state).toBeGreaterThan(0);
  await test.info().attach(state + '.json', {
    body: JSON.stringify({ violations: report.violations, incomplete: report.incomplete }),
    contentType: 'application/json',
  });
  const issues = report.violations.map(rule => ({
    rule: rule.id, help: rule.helpUrl, count: rule.nodes.length,
    examples: rule.nodes.slice(0, 2).map(n => [n.target, n.failureSummary]),
  }));
  expect.soft(issues, 'axe ' + state).toEqual([]);
}
