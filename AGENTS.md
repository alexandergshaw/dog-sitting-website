# Dog-sitting website development

Always use a pull request into `main`. Never push, force-update, or write
`main` directly, including through an API. Start from current origin/main,
use a topic branch, and wait for all required checks on the PR. Resolve any
review threads. Merge through GitHub using a merge commit without bypasses.
Recheck the head, base and tree before merging. Verify the merged revision
on GitHub, Vercel and the public site. Use a new PR for reverts as well.
Follow [the release policy](docs/loop/release-safeguards.md).

For multi-step changes, read [the dev loop](docs/DEV_LOOP.md) and
[this repository's checks](docs/loop/this-repo.md). Scope the requested work,
record acceptance criteria, and keep implementation and independent verification
separate. Use the local loop CLI when a durable record is needed.

Use the [testing phase](docs/AGNOSTIC_LOOP_USAGE.md#mandatory-testing-phase) for
feature work. Record the checks actually run and any pending live verification.
The repository preset generates disabled provider settings. Keep local loop
state in `.agnostic-loop/`.
