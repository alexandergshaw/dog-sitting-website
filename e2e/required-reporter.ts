import { basename } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestStep } from '@playwright/test/reporter';

// Playwright normally treats a skipped test as a successful run. Require every
// tracked scenario and each suite, even when a second project has passing tests.
const booking = { 'booking.pw.ts': 16, 'rebook.pw.ts': 4, 'motion.pw.ts': 11, 'admin.pw.ts': 14 };
const visual = { 'visual.pw.ts': 7, 'admin-visual.pw.ts': 17, 'customer-visual.pw.ts': 48, 'email-visual.pw.ts': 26 };
const accessibility = { 'accessibility.pw.ts': 3, 'admin-axe.pw.ts': 9 };
const extended = { ...booking, ...accessibility };
const scans: Record<string, number> = { 'accessibility.pw.ts': 14, 'admin-axe.pw.ts': 29 };
const required: Record<string, Record<string, number>> = {
  booking, accessibility, visual, firefox: extended, webkit: extended,
};

function hasComparison(steps: TestStep[]): boolean {
  return steps.some(step => (step.category === 'expect' && step.title.includes('toHaveScreenshot') && !step.error)
    || hasComparison(step.steps));
}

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
      const project = this.suite.suites.find(s => s.project()?.name === name);
      if (!project || !required[name]) {
        issues.push('Missing or unregistered project: ' + name);
        continue;
      }
      if (project.project()?.retries !== 0 || project.project()?.repeatEach !== 1) {
        issues.push('The release suite requires one attempt per scenario: ' + name);
      }
      const tests = project?.allTests() ?? [];
      if (name === 'visual' && project?.project()?.ignoreSnapshots) {
        issues.push('Visual comparisons cannot be disabled');
      }
      for (const [file, count] of Object.entries(required[name] ?? {})) {
        const cases = tests.filter(t => basename(t.location.file) === file);
        if (cases.length < count) issues.push(name + ' requires at least ' + count + ' cases from ' + file);
        if (name === 'visual' && process.platform === 'linux') {
          for (const scenario of cases) {
            if (!scenario.results.some(result => hasComparison(result.steps))) {
              issues.push('Missing screenshot comparison — ' + scenario.titlePath().join(' / '));
            }
          }
        }
        // Several page states are scanned inside one test. Removing one scan
        // must not silently reduce coverage while the test count stays green.
        if (scans[file]) {
          const reports = cases.flatMap(t => t.results.flatMap(r => r.attachments))
            .filter(a => a.contentType === 'application/json' && a.name.endsWith('.json'));
          const states = new Set(cases.flatMap(t => t.results.flatMap(r => r.attachments
            .filter(a => a.contentType === 'application/json' && a.name.endsWith('.json'))
            .map(a => t.id + ':' + a.name))));
          if (states.size < scans[file] || states.size !== reports.length) {
            issues.push(name + ' requires ' + scans[file] + ' distinct axe reports from ' + file);
          }
          for (const report of reports) {
            try {
              const scan = JSON.parse(report.body?.toString('utf8') ?? '');
              if (!Array.isArray(scan.incomplete) || !Array.isArray(scan.violations) || scan.violations.length) {
                issues.push('Missing or failing axe results: ' + report.name);
              }
            } catch {
              issues.push('Unreadable axe results: ' + report.name);
            }
          }
        }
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
