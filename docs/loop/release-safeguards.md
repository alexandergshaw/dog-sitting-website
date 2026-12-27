# Releasing through a pull request

## Plan and research

1. Protect main at GitHub, including administrator changes. Require a current
   pull request and successful checks before a merge. Keep the independent
   AGN review. Verify the merged source tree and public deployment separately.
2. Check the CI configuration itself. Verify dependencies and test inventory,
   run the full production build and exercise guest, admin and email workflows.
3. Separate changing advisory feeds and live services from deterministic
   regression tests. Preserve evidence and provide a tested revert path.

The choices below reflect a small, single-maintainer booking website.

| Evidence | How it applies here |
| --- | --- |
| [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) and [commit associations](https://docs.github.com/en/rest/commits/commits#list-pull-requests-associated-with-a-commit) | Enforce PRs on the server, require GitHub Actions as the source, and verify that the production merge belongs to a merged PR. Zero required human approvals lets a sole maintainer merge their own PR. |
| [Saleor’s commerce deployment process](https://github.com/saleor/configurator/blob/main/docs/ci-cd/README.md) uses PR previews, machine-readable evidence and drift checks. [Next.js tests](https://github.com/vercel/next.js/blob/canary/contributing/core/testing.md) exercise production builds. | Check the built app with synthetic integrations, verify actual test results and monitor the effective main policy for drift. The site remains on its last passing version while a new build is checked. |
| [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use), [npm clean installs](https://docs.npmjs.com/cli/commands/npm-ci/) and [actionlint](https://github.com/rhysd/actionlint) | Grant minimal permissions, pin actions and tools, disable dependency install scripts and check the lockfile. PR jobs never receive booking credentials. |
| [Playwright CI](https://playwright.dev/docs/ci) and [visual comparisons](https://playwright.dev/docs/test-snapshots) | Use a single browser worker, a fixed OS family, locale and guest time zone, deterministic fixture records, Linux-only baselines and no retries. Native fonts, browser packages, hosted images and Orca timing can still vary. |
| [Vitest JSON reports](https://vitest.dev/guide/reporters), [reusable workflow outputs](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#jobs-context) and [Vercel checks](https://vercel.com/docs/deployment-checks) | Assert actual completed cases and separate step outcomes. Vercel must require Release gate so a missing prerequisite cannot silently promote production. |
| [Dependency review](https://github.com/actions/dependency-review-action), [Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference) and [CodeQL](https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning-with-codeql) | Screen PR dependency changes, publish code findings, and group reviewable update PRs. No automated merges. A weekly audit checks current production advisories separately from the fixed regression inputs. |

## Enforced path

- Start a branch from current origin/main. Open a PR for every change,
  including emergency fixes, automation changes and rollbacks. Never send a
  direct update to main. Use a merge commit so the AGN delivery check can
  follow the reviewed head through the merge.
- [Main via verified pull requests](https://github.com/alexandergshaw/dog-sitting-website/settings/rules/30585063)
  targets main with no bypass entries. It blocks force pushes and deletion,
  requires resolved review threads and up-to-date PR branches, and requires
  eight GitHub Actions checks. These cover Linux, Chromium, accessibility,
  Firefox/WebKit, Orca, Safeguards, Dependency review and the Release gate.
  A new commit invalidates the previous candidate for review.
- [Booking](../../.github/workflows/booking.yml) runs on pushes and PRs
  without path filters. Obsolete PR runs can be cancelled. Main runs keep
  their own identity. The aggregate job always runs and requires all five
  prerequisite jobs plus both extended test steps. Its Safeguards dependency
  checks action and runtime pinning, untrusted events, credential persistence,
  workflow syntax, provenance, diff hygiene, tracked private paths, reference
  counts, lockfile integrity and two additional time zones.
- [Security](../../.github/workflows/security.yml) reports independently.
  New high or critical dependency advisories block PRs for runtime,
  development and unknown scopes. Separately, check
  the CodeQL findings in Security and Quality. A completed scan alone does
  not mean all findings are resolved. The scheduled audit and main policy
  monitor need live GitHub or registry data. Investigate any failure.
- GitHub evaluates the PR integration tree. After merge, require the before
  SHA, tested head as second parent, equal head and merge trees, and a matching
  merged GitHub PR targeting main. The release gate is a required Vercel
  deployment check. Live verification waits for the exact public revision
  and uses disposable browser storage. It allows same-origin reads and one
  precisely matched availability query. Never send a test booking to production.

## Reproduce and maintain

Use the exact Node version in `.node-version` with its bundled npm, UTC, and a
clean Linux checkout. Run the [full AGN checks](booking-ci.md) and these additional checks.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm run ci:check
npm run lint -- --max-warnings=0
npm test -- --reporter=default --reporter=json --outputFile.json=coverage/vitest.json
npm run ci:vitest
node ci/rules.mjs
```

Add new test files and minimum counts to `ci/required-tests.json`. Explain
any intentional reduction in the PR. Check each changed image before
committing a new Linux reference. Preserve the exact names of external
checks. Update pinned tools and matching policy tests together. For a
deliberate change in repository rules, update the monitor in the same PR.

A failure blocks that candidate. Inspect the job log and its seven-day
artifacts. Reproduce a code failure locally and fix it in the PR. Rerun
only a confirmed infrastructure failure. A live failure happens after
promotion. Identify the last verified production deployment, revert the
offending merge with a new PR, run all checks and confirm public revision,
mobile and desktop behavior. Never weaken protections to recover.
