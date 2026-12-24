# Booking release checks

A push or pull request runs [the required workflow](../../.github/workflows/booking.yml).
Vercel builds the project in parallel. Only a successful production candidate
should receive the omahadogden.com domain.

## Required checks

Keep these exact GitHub job names configured for **Production** under
Vercel → Settings → Build and Deployment → Deployment Checks.

| GitHub job | Required behavior |
| --- | --- |
| Omaha / Linux regression | Clean install, generated backlog match, lint, nonincremental typecheck, production build and full Vitest |
| Omaha / Playwright | Chromium booking paths and Linux image comparisons at seven widths |
| Omaha / Accessibility | Full-page axe scans at two widths across five booking states and keyboard traversal |
| Omaha / Release gate | Requires the three jobs above, the extended workflow and both of its individual jobs to succeed. Runs even on failure. |

Do not filter the workflow by path. When renaming a job, import its replacement
from a branch commit in Vercel first. The GitHub job name is the external link.
An administrator can override settings or force a promotion. Never use an override
as evidence that a candidate passed. Re-run the failed job after an infrastructure
failure. For a code defect, fix it in the branch and verify the new revision.

## Running locally and in AGN

Use Node 24, a clean working directory and a Linux host. GitHub uses Ubuntu 24.04.
Install dependencies, then build before running the browser suites.

```sh
npm ci
npx playwright install --with-deps chromium
npm run backlog:check-generated
npm run lint
npm run typecheck
npm run build
npm test
npm run test:booking
npm run test:accessibility
```

The AGN repository preset schedules the same two Playwright projects for booking
and visuals together, and a separate accessibility run. It records the exact
unfiltered CLI invocations on Linux. Testing-phase acceptance requires those
records and the four original Linux gates for the same candidate. Existing
custom policies need the two new commands and exclusions from
`repositoryPolicy` in `src/tools/agnostic-loop/dispatch-example.ts`.
Use the independent verifier and checker in [the testing phase](../AGNOSTIC_LOOP_USAGE.md#mandatory-testing-phase).
CI results can be included in the review packet. A green GitHub run alone
does not constitute the independent review.

The local production build uses a loopback-only harness on port 3487. It
substitutes private storage, Google Calendar, token exchange and owner email,
and resets the state between tests. Use a clean checkout without .env files.
Never supply production credentials or actual guest data. The test server is
outside the Next application. The public smoke test has its own configuration,
no booking fixtures and no form submission.

In the CI report, inspect the trace, screenshot difference and axe attachments
for the state that failed. The required reporter also rejects missing files,
unexpected test counts below the tracked minimum, skipped tests and expected
failures. Keep the minimums current when adding scenarios. To review intentional
visual changes, regenerate in the Linux runner environment and inspect each diff.

```sh
npx playwright test --project=visual --update-snapshots=all
npm run test:booking
```

The committed controls images cover 320, 390, 430, 768, 1024, 1440 and 1920 px.
Geometry assertions verify both outside edges of each control at every width.
Axe checks WCAG A and AA rules through 2.2. Incomplete findings are available
for review. Browser and speech tests complement testing with actual users.

## Extended and live verification

[Extended checks](../../.github/workflows/extended.yml) run as part of every
release check, including pushes, version tags and pull requests. They also run
nightly at 08:17 UTC and by manual dispatch. The release gate checks both
[reusable workflow job results](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#jobs-context)
so missing or skipped jobs fail the gate. Firefox and WebKit repeat
the booking and accessibility tests. Orca runs with headed Chromium inside a
disposable Linux desktop. The test checks the ordered speech from the booking steps.
The artifact contains the resulting synthetic transcript. Listen to the reader
separately when reviewing speech clarity, timing or duplicate announcements.

After a push to main, the live verification job waits for the public revision
endpoint to match that commit. It checks two widths on omahadogden.com and
stops at the request step. Only same-origin reads and a single date-only
availability check per browser context are permitted. If every date in the
checked months is full, the test verifies the no-dates guidance. Run
`npm run test:smoke` independently for the current site, or supply
`EXPECTED_REVISION` to require a specific commit. A failed live verification
requires investigation and a fresh release or rollback. It runs **after**
promotion so it must not be added as a Vercel promotion prerequisite.

## Verifying enforcement

Test proposed changes to the release policy with an isolated branch that
breaks a test assertion, keeping deployable application behavior intact.
Confirm the failed jobs on the same GitHub commit. A production-targeted
build should show **Checks Failed**, remain staged, and leave the previous
domain assignment in place. Verify a corrected revision clears the four
requirements and that the smoke test observes that revision on the public site.
