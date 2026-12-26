# Dog-sitting website checks

Run commands from the repository root after `npm ci`. Use Node.js 24 or newer
for the loop CLI.

| Command | Coverage |
| --- | --- |
| `npm run lint` | Repository ESLint checks |
| `npm run typecheck` | Next.js route type generation and nonincremental TypeScript checking |
| `npm test` | Vitest suite, including the imported loop and backlog tests |
| `npm run test:paths -- <file1> <file2>` | Verify that each named test file actually ran |
| `npm run build` | Next.js production build |
| `npm run test:booking` | Booking and admin workflows, plus Linux screenshots of customer screens, admin screens and booking emails on mobile and desktop |
| `npm run test:accessibility` | Guest and admin full-page axe scans and keyboard navigation |
| `npm run test:browsers` | Repeat booking and accessibility in Firefox and WebKit |
| `npm run test:orca` | Check the speech log of Orca with headed Chromium on Linux |
| `npm run test:smoke` | Read-only checks after deployment |
| `npm run backlog:check-generated` | Backlog Markdown matches `docs/backlog.yml` |

The website's paths are `app/`, `components/`, `lib/`, `data/`, and `public/`.
The loop tooling lives in `src/tools/`. Its offline fixtures exercise the loop
and evidence checks. For customer-facing changes, exercise the affected pages
in a browser, including mobile layout and keyboard interaction where applicable.
Use controlled email and test submissions for booking verification. Production
is [omahadogden.com](https://omahadogden.com/).

Follow [the release checks](booking-ci.md) to install the pinned browser runtime,
reproduce failures and verify the production domain after promotion.

The repository preset requires observed Linux checks for release evidence. A
local Windows run can still be used to diagnose failures. Review the preset's
path scope and local file exclusions before configuring a run.
