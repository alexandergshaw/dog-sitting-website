# Development loop

This is the teaching-assistant development loop, adapted for the dog-sitting
website from [upstream commit 01cfe107](https://github.com/alexandergshaw/teaching-assistant/tree/01cfe1075eced09a23a545c0fe797018937ed1bc).

1. Scope the requested change and list its affected paths, acceptance criteria,
   and constraints. Check [the backlog](BACKLOG.md) for overlapping work.
2. Plan implementation and design failure-sensitive tests before writing code.
   Identify which checks require a browser, an external service, or production.
3. Implement within the checked scope. Use separate contexts for the author and
   reviewer and run concurrent changes only where ownership is disjoint.
4. Complete the [testing phase](AGNOSTIC_LOOP_USAGE.md#mandatory-testing-phase)
   with independent execution and evidence tied to the candidate. Record
   failures, retests, and any open observations.
5. Record verified behavior in [REGRESSION.md](REGRESSION.md). When publication
   is requested, verify the reviewed candidate on `origin/main` and check the
   applicable production workflow. Update the backlog with the outcome.

| Reference | Use |
| --- | --- |
| [Local gates and site boundaries](loop/this-repo.md) | Commands and what they cover |
| [Booking release checks](loop/booking-ci.md) | Required browser gates, independent verification and Vercel promotion |
| [CLI and manual adapter](AGNOSTIC_LOOP_USAGE.md) | Run the offline demo, manage evidence, and check delivery |
| [Provider-neutral specification](LLM_AGNOSTIC_DEV_LOOP.md) | Workflow and evidence contracts |
| [Seats](loop/seats.md), [iteration caps](loop/iteration-caps.md), [wave dispatch](loop/wave-dispatch.md) | Assign work and check handoffs |
| [Parallel disjointness](loop/parallel-disjointness.md), [change stress testing](loop/change-stress-testing.md) | Plan concurrent work and stress cases |

The imported cards and Claude seat definitions retain historical teaching-app
examples. Use this repository's gate commands and application paths for active
work.
