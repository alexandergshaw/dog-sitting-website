import { basename } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite } from '@playwright/test/reporter';

// Playwright normally treats a skipped test as a successful run. Require every
// tracked scenario and each suite, even when a second project has passing tests.
const booking = { 'booking.pw.ts': 11, 'admin.pw.ts': 10 };
const accessibility = { 'accessibility.pw.ts': 3, 'admin-axe.pw.ts': 5 };
const extended = { ...booking, ...accessibility };
const required: Record<string, Record<string, number>> = {
  booking, accessibility, visual: { 'visual.pw.ts': 7 }, firefox: extended, webkit: extended,
};

export default class RequiredReporter implements Reporter {
  private suite!: Suite;
  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite;
  }

  async onEnd(result: FullResult) {
    if (result.status !== 'passed') return;
    const selected = process.argv.filter(arg => arg.startsWith('--project=')).map(arg => arg.slice(10));
    const projects = selected.length ? selected : Object.keys(required);
    const issues = [];
    for (const name of projects) {
      const tests = this.suite.suites.find(s => s.project()?.name === name)?.allTests() ?? [];
      for (const [file, count] of Object.entries(required[name] ?? {})) {
        const actual = tests.filter(t => basename(t.location.file) === file).length;
        if (actual < count) issues.push(name + ' requires at least ' + count + ' cases from ' + file);
      }
      for (const test of tests) {
        if (test.expectedStatus !== 'passed' || test.results.length !== 1 || test.results[0].status !== 'passed') {
          issues.push(name + ' did not pass cleanly — ' + test.title);
        }
      }
    }
    if (issues.length) {
      console.error(issues.join('\n'));
      return { status: 'failed' as const };
    }
  }
}
