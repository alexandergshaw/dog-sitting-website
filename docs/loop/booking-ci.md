# Booking release checks

A push or pull request runs [the required workflow](../../.github/workflows/booking.yml).
Vercel builds the project in parallel. Only a successful production candidate
should receive the omahadogden.com domain.

## Required checks

Use the [PR release policy](release-safeguards.md) on every change. GitHub
requires all four jobs below plus both extended jobs, Omaha / Safeguards
and Omaha / Dependency review on an up-to-date PR. The Release gate also
requires Omaha / Safeguards. Keep the live check out
of pre-merge and Vercel promotion requirements.

Keep these exact GitHub job names configured for **Production** under
Vercel → Settings → Build and Deployment → Deployment Checks.

| GitHub job | Required behavior |
| --- | --- |
| Omaha / Linux regression | Clean install, generated backlog match, lint, nonincremental typecheck, production build and full Vitest |
| Omaha / Playwright | Guest booking, admin decisions and Care Calendar in Chromium, with 48 booking flow, 7 control, 17 admin and 26 booking email screenshot comparisons on Linux |
| Omaha / Accessibility | Guest and admin keyboard traversal and full-page axe scans, including phone and desktop admin workflows |
| Omaha / Release gate | Requires Safeguards, the three jobs above, the extended workflow and both browser and speech step outcomes. Runs even on failure. |

Do not filter the workflow by path. When renaming a job, import its replacement
from a branch commit in Vercel first. The GitHub job name is the external link.
An administrator can override settings or force a promotion. Never use an override
as evidence that a candidate passed. Re-run the failed job after an infrastructure
failure. For a code defect, fix it in the branch and verify the new revision.

## Running locally and in AGN

Use Node 24, a clean working directory and a Linux host. GitHub uses Ubuntu 24.04.
On minimal Ubuntu images include `fonts-dejavu-core` so symbols use the same
font as the GitHub runner. Check font fallback before updating any images.
Install dependencies, then build before running the browser suites.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run ci:check
node node_modules/playwright/cli.js install --with-deps chromium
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

The local production build uses a loopback-only harness on port 3487.
The WebKit project needs OpenSSL on PATH. It uses a separate HTTPS listener
on 127.0.0.1:3488 with a temporary certificate so that it can send the
production Secure session cookie. Only the local WebKit project accepts
the self-signed certificate. Neither the machine trust store nor the live
smoke configuration changes.

The harness substitutes private storage, Google Calendar, token exchange
and email delivery. It resets state between tests. Use a clean checkout
without .env files.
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
The Linux reporter requires a successful screenshot comparison in each visual
case. Keep snapshots enabled and leave CI in comparison mode. To regenerate
only admin references after an intentional change, run
`npx playwright test --project=visual admin-visual.pw.ts --update-snapshots=all --reporter=list`
on Linux with the pinned Chromium build. Review the changed PNGs under
`e2e/admin-visual.pw.ts-snapshots/` and rerun the full booking gate unchanged.

Axe checks WCAG A and AA rules through 2.2. Incomplete findings are available
for review. Browser and speech tests complement testing with actual users.

## Customer booking screenshots

`customer-visual.pw.ts` covers 24 states at both 390 × 844 and 1440 × 900.
Each case checks the entire booking section at its natural height. Only the
sticky site header outside that section is hidden during capture. The tests
use the real date input to reach May 2035. Keep this fixture in a future year
when refreshing the references, preserving weekday and conflict expectations.

| Step | What to inspect |
| --- | --- |
| Choose Care | Identical selection for full and open dates, single daycare, consecutive days, boarding nights and invalid pickup |
| Repeat Weekly | Two weekdays, user-selected skips, Never Ends, expanded visits, totals and weekly estimates |
| Request Your Stay | Default text, two and three dogs, saved details, removal, changed availability, edited dates and all four methods |
| Handoff and receipt | Rover with or without times, simulated Text, Email and Nextdoor requests, pending status and follow-up messages |
| Book Again | Selected shortcut, fresh calendar, prefilled weights and crate answers, blank names and contact fields |

`rebook.pw.ts` exercises the [returning customer flow](returning-customers.md)
in all three engines. Four cases cover consent, reuse on a full day,
selective reuse, replacement, two-tab deletion, legacy cleanup, expiry and
blocked storage. The tests use the real public form and the local providers.

Receipts must match a single pending request, one simulated owner notice and
no calendar writes. The test verifies the generated reference against the
stored ID and follow-up text before replacing only its random token for capture.
The Rover cases stop before navigation. No profile is contacted.

For an intentional customer layout change, regenerate only the affected
cases on Linux. For example, to update both widths of the two-weekday test,
run the following and inspect both PNGs before running the unfiltered gate.

```sh
npx playwright test --project=visual customer-visual.pw.ts --grep 'Repeat weekly on two weekdays' --update-snapshots=all --reporter=list
git diff --stat -- e2e/customer-visual.pw.ts-snapshots
npm run test:booking
```

## Booking email screenshots

`email-visual.pw.ts` checks 13 complete messages at 390 × 844 and 1440 × 900.
It submits fictional May 2035 bookings through the public form. Admin actions
generate the customer decisions. The local Resend double captures the actual
outbound HTML, subject, plain text, reply address and attachment presence.

| Recipient | Bookings and checks |
| --- | --- |
| Admin | Single daycare, two-dog boarding, eight visits and Never Ends. Inspect the request channel, handoff windows, per-date availability, dog details and request-specific review link. |
| Customer | The same four approvals. Check the photo, exact times, dates, calendar button and attachment, multiline note, Venmo amount and weekly pricing. |
| Customer | Free care, quote later, declined request, updated times and cancellation. Verify that no payment link remains and that only applicable calendar actions appear. |

Each message opens in a separate document. The browser can load only the
expected logo, illustration, photograph and icons from local files.
New approvals place Milo above the deck photo. Check the fallback without
transforms or images and keep updated, cancelled and declined messages
free of the welcome artwork. The tests verify the
generated booking reference and admin check time before substituting fixed
display values. They check link targets without following them. No mail is
delivered. These are Chromium renderings of HTML before inbox processing.
They do not reproduce Gmail, Outlook or Apple Mail rendering engines, dark
mode or automatic image blocking.

To review an intentional change, target only the affected email cases in
the pinned Linux environment. Inspect the full PNGs before committing.

```sh
npx playwright test --project=visual email-visual.pw.ts --grep 'Customer confirmation' --update-snapshots=all --reporter=list
git diff --stat -- e2e/email-visual.pw.ts-snapshots
npm run test:booking
```

## Admin coverage

The same AGN and GitHub commands run the admin files. The reporter requires
at least fourteen cases from `admin.pw.ts` and nine from `admin-axe.pw.ts` in
each applicable browser project. It also requires 29 admin and 14 guest axe
reports per browser. Run the full commands above for acceptance.
For diagnostics, run a single file with the list reporter, for example
`npx playwright test --project=booking admin.pw.ts --reporter=list`.

Each case uses a fresh browser context and resets private storage, calendar
events, captured email and one-shot faults. The harness generates a temporary
sign-in key and exercises the real admin form and session cookie. Functional
and axe tests create requests with the guest form. Test data stays on loopback.
No business credentials are needed and no admin actions run against the public site.

The 17 visual cases seed a fictional week in May 2035 with matching calendar
occupancy and booking records. At 390 × 844 and 1440 × 900, review sign-in,
the populated calendar and agenda, individual visit controls, capacity,
the booking queue, a two-dog review, an approved stay and a declined request.
Mobile also checks the weekend end of the horizontally scrolling timeline.
Only the live availability timestamp is standardized after checking its format.
The tests check gutters and horizontal overflow on every OS. Pixel comparisons
use Linux Chromium so platform fonts and native date controls stay consistent.

The calendar fixture supports one-time stays, finite lists of dates and the
weekly Tuesday series used here. It expands occurrences in Omaha time,
checks conditional updates and cancellations for one-time bookings and
refuses edits to the series master. Tests inspect persisted exceptions,
capacity and both handoff windows, including a failed pickup followed by a
retry after the simulated lease expires. This checks the application's
Calendar requests. It does not exercise a live provider account.

The admin scans cover sign-in, pending requests, both decisions, boarding,
visit editing, invalid times, a successful move, capacity and the other eight
admin sections. Orca checks that both decisions and the individual visit
controls are announced in order. The speech job requires the Linux packages
listed in `extended.yml`.

## Extended and live verification

[Extended checks](../../.github/workflows/extended.yml) run as part of every
release check, including pushes, version tags and pull requests. They also run
nightly at 08:17 UTC and by manual dispatch. The release gate checks both
[test step outcomes](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context)
so missing or skipped jobs fail the gate. Firefox and WebKit repeat
the guest and admin booking and accessibility tests. Orca runs with headed Chromium inside a
disposable Linux desktop. The test checks the ordered speech from the booking steps.
The artifact contains the resulting synthetic transcript. Listen to the reader
separately when reviewing speech clarity, timing or duplicate announcements.

After a PR merges into main, the live verification job waits for the public revision
endpoint to match that commit. It checks two widths on omahadogden.com and
stops before sending. It checks opt-in, reload, Book Again, and Forget in
a temporary browser context. Permit only same-origin GET and HEAD requests.
Check that every day of the next month is selectable, the page contains no
occupancy data and the details step opens without a server action. Run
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
