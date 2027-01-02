# Regression record

Record verified application behavior here as the site changes. Include the
scenario, the command or observation that checked it, and any coverage gaps.

## Drop-off and pickup selectors

On one-time daycare and overnight boarding, the drop-off date and time
share the first row. Pickup uses the row below, including on desktop.
Milo sits near the right corner of the drop-off time. The pickup date
border passes between George's near and far paws. The artwork is decorative
and leaves the native form controls available to touch and keyboard users.
At single-column widths the drawings are hidden. Weekly daycare keeps its
separate date and time rows, including Never Ends.

Run `npm run test:booking` to check layering and alignment at seven widths
and compare the Linux customer screenshots. Check both directions of text,
enlarged text and the site with images unavailable. Confirm the date and
time fields still take focus, retain values and show invalid pickup guidance.

## Sandbox schedule

Run `npm test -- lib/sandbox-limits.test.ts`. The 14 cases use simulated
API responses. They cover production-only authentication, status changes,
pagination, the 30-minute boundary, concurrent starts and the single owner
briefing. Each production deployment uses its own Vercel OIDC token and
`CRON_SECRET`. Only the two Dog Den projects share the production
`ODD_SANDBOX_PEER_SECRET` for read-only checks of the oldest start time.

Every minute each project stops its own sessions aged 30 minutes or more.
Of the remaining sessions, the earliest start wins. Exact cross-project
ties favor the primary site. A failed peer check leaves the local survivor
running and returns 503 for investigation. Each new scheduled run retries
from current state. Schedule latency can permit brief overlaps or overruns.
After release, verify both projects log successful scheduled requests to
`/api/sandbox-limits`. Revert by PR if either site fails its live checks.

## Opening photo

The deck photo in the first slide shows George and Milo in separate chairs.
Keep the existing deck selection key for saved placements. George's solo photo
remains selectable in admin. Check the first photo, caption and navigation in
`e2e/motion.pw.ts`, then verify the crop on narrow phones and wide screens.

## Public review quotes

The opening carousel, its spoken updates and the Customer Reviews section show
the quoted text without a byline, service label or source. The admin retains
the original review details. Check neutral public keys and saved quote styles
in `lib/site-editor.test.ts`, then check the carousel, focus and full reviews in
`e2e/motion.pw.ts`. Verify the published quotes on mobile and desktop.

## Dog age and breed

Age and breed are optional per dog on site requests by text, email and
Nextdoor. Rover uses its own dog profiles. Check the parsed request, private
admin details and escaped owner notice, including a second dog, blank and
malformed values, and edits to the dates. Applying saved weight and crate
settings must preserve typed answers without storing age or breed locally.
Covered by booking-requests, booking, rebook, customer visual and live smoke
tests. Use simulated notifications and calendar writes for submission tests.

## Oatmeal & Caramel

- Admin and booking mail now use the same default palette. In
  `npm run test:booking`, check all 17 admin and 26 booking email views on
  Linux. Keep the guest flow unchanged. Inspect the Care Calendar, booking
  decisions and keyboard focus, plus the calendar and payment actions in
  customer mail. Check the separate accepted and declined reply labels.
  The Edit Obligation control must announce its visible label followed by
  the current task title, including after renaming a task.
- Run `npm test -- lib/booking-requests.test.ts lib/booking-amp.test.ts` for
  HTML action styles and destinations, the live calendar email palette
  and the plain-text alternative. Check that a name of 80 unbroken
  characters wraps inside the heading on a 320 px screen in HTML and AMP.
  Mail tests use local fixtures only.
- In a Linux production build at 390 and 1440 px, the header and page share
  an oatmeal background. Check the coffee headline, caramel Request Care
  buttons, gold review rule, sand booking band and cream form. The selected
  service is filled on compact screens and uses a lighter tint with a check
  on wide screens.
- Run `npm run test:booking` to compare all 48 customer and seven control
  images. The controls suite also checks computed colors outside the image
  crops. Run `npm run test:accessibility` for keyboard and contrast checks.
- In Appearance, check that the default preview matches the customer page
  and a custom background still takes precedence. With a dark page, Clear
  Dates must remain caramel on the light booking card. The admin interface
  keeps its default colors when a guest background is customized.

## Customer Responses to Daycare Alternatives

- Run `npm test -- lib/booking-requests.test.ts` to check a single answer per
  offer, action-specific links, expiry, replacement and linked follow-ups,
  stale admin decisions, simultaneous responses and interrupted approvals.
- In `npm run test:booking`, `npm run test:accessibility` and
  `npm run test:browsers`, use the isolated guest email to review a date.
  Opening a link must leave the queue unchanged. Accept one day, decline
  another, then confirm just the agreed visit in the Care Calendar. The
  decline cannot be overridden. Check that a previously used link cannot
  change a reply or reveal other visit details.
- Local Chromium and axe checks cover the confirmation and receipt at phone
  and desktop widths. Verify the published contact address and guest reply
  address are alex@omahadogden.com. Use simulated mail, calendar and private
  storage for all responses and only read publicly visible pages in production.

## Recurring Daycare Decisions

- Run `npm test -- lib/visit-decisions.test.ts lib/booking-requests.test.ts`
  for selected dates, rebased handoffs, single-visit and fixed calendar files,
  duplicate submissions, conflicts between linked requests, offer-only email,
  interrupted approvals and an open-ended request beyond its initial preview.
  Check both orders of a collision between a linked proposal and a moved
  weekly visit. If a partial Google event is deleted during sync, verify the
  original pending request can be retried with fresh Google event IDs.
- Run `npm run test:booking`, `npm run test:accessibility` and
  `npm run test:browsers`. In the Care Calendar, mix an approval, a decline
  and a suggested day. Check for one guest email. Verify only confirmed
  visits affect capacity, handoffs and payment. Confirm a suggested date
  after agreement and check later weeks remain pending. Recheck with a
  newly full date and verify the form keeps the suggestion for correction.
- The local provider fixtures and mobile and desktop axe checks exercise
  the signed-in UI. Production smoke checks remain read-only. Never submit
  a real decision to test delivery.

## Request Care and Private Capacity

- The public calendar and request action accept the guest's full selection
  without fetching or returning occupancy. Full days, a lost spot, extra dogs,
  a saved group and a disconnected calendar all reach the same pending queue.
  Only a successful save earns a reference. The owner's notification checks
  capacity after the response. A duplicate submission reuses the request.
- Run `npm run test:booking` and `npm run test:accessibility` with the isolated
  fixtures. Linux Chromium passed all 46 functional and accessibility cases.
  Review the guest desktop and phone images, including the expanded list of
  visits, plus both admin request previews. The failed approval scenario
  preserves the pending request and offers private date and reply links.
- `lib/request-flow.test.ts` verifies that public content never reads private
  calendar data, receipt delivery is independent of Google and mail, and
  invalid input or a failed write never produces a new request. All four
  cases passed in Linux Vitest. The public smoke test permits only reads.
- Long fixed stays and fixed weekly daycare use the same pending request,
  estimate, receipt and owner review as short stays. Only Never Ends uses an
  eight-week preview and weekly pricing. The series editor shows 120 visits
  at a time, with all selected visits included in pricing and submission.
- In `e2e/booking.pw.ts`, submit boarding and daycare across a leap year,
  extend a fixed series while preserving skips, and skip a visit after the
  first page. Expect exactly one pending request and no calendar writes.
  The Linux visual references for short stays remain unchanged.
- `lib/booking-requests.test.ts` covers 93 and 1,001 units, dense fixed
  schedules, duplicate submissions, malformed payloads and final-day conflicts.
  `lib/google-calendar.test.ts` checks all 401 days across private calendar
  queries. A failed later query must fail the entire lookup.

## Keeping skipped weekly visits

- In the guest calendar, keep exceptions by date within the current finite
  daycare series. Adding or removing a weekday, rechecking the same service,
  editing dog count or revisiting dates must never undo an exception. Turning
  a weekday off hides its exceptions. Turning it back on reapplies them.
- Count and restore only exceptions on selected weekdays. Restoring a
  visit updates the estimate even when the date is privately full. Keep skips
  within an edited date range. A fresh series, another service, a frequency
  change, Never Ends or Clear Dates starts with no skips.
- Use the isolated server to test two dogs on Tuesdays and Thursdays with
  one spot on May 15, 2035. Verify calendar selection, focus, series totals,
  request summary and exact queued dates after edits. Check multiple skips,
  explicit restore and new-series boundaries. Run `npm run test:booking` and
  `npm run test:browsers`. Keep real capacity and customer data untouched.
- Before the fix, the three focused Playwright cases failed in Chromium.
  Adding Friday yielded 12 visits instead of 11, hiding a weekday erased
  the restore option for a different day, and removing a weekday reselected
  a skipped date. The corrected cases passed in Chromium and WebKit, including
  a pending two-dog request for only May 1, 8 and 22 at a total of $120.

## Guest Interaction Feedback

- Run `npm run test:booking` and `npm run test:browsers`. The sixteen cases in
  `e2e/motion.pw.ts` run with motion enabled in Chromium, Firefox and WebKit.
  Existing reduced-motion visual references remain unchanged.
- Follow Request Care and View Rates with pointer and keyboard. Check for
  one blink and one introduction per visible service. Replay each service
    drawing separately. Check three tennis ball rays, three rays per tail and three
  rising Z’s. Direct entry and scrolling stay still. Reduced motion hides
  all replay controls. A new saved request gets a seal and heart. Follow-up copy shows
  a paw only on success. Leave the manual fallback and status text usable.
  - Check both service drawings sit above their titles at every size. Check
    aligned title, description, rate and request rows on paired cards. With
    less than 20.5rem of usable width, check that the cards stack in order.
    At 360px and 200% text on desktop, check the link text itself for wrapping.
  - In Our Dogs, check the sleeping George along his photo's upper edge
    and Milo in a play bow at the lower right of his. Keep photo edges and
    captions aligned. Check three Zs and three wag marks independently.
  - Compare the visible size of the playing and sleeping pairs. Check that
    the Zs stay aligned and the replay areas remain the same size.
  - Hover on the welcome, daycare, boarding, George, Milo, peeking, gallery,
    missing-page and new receipt drawings in `e2e/motion.pw.ts`. Verify one
  response per entry. Hold the primary mouse button over each after it settles.
  Look for immediate ink before release, without a second play on click. Check
  touch scroll versus tap, Space and Enter, preference changes, unchanged focus
  and service choices, and no additional requests. Duplicate receipts stay still.
    Reverse Tab quickly across the boarding pair and the next link. Tap the
    exposed drawing when the sticky header obscures its top edge.
  - Check that Before You Book has only its heading and three visible questions
    and answers, with no artwork or replay control. The footer keeps its
    wordmark and three links without an illustration or replay button.
    The peeking pair is the only illustration
    at Contact. Keep it centered at the left edge of the resizable text
    field without changing typed text or submitting the form.
    A missing page must return HTTP 404,
    show the sniffing pair and lead home. Verify these states before release
    and repeat read-only checks on the public domain.
- For a single date check the tilted caramel paw with an upright cream number.
  For contiguous stays check just two paws and the full-width tan band on
  interior dates, including weekends and a change of month. A weekly visit
  has a paw and a repeat mark. Skipping it removes both. Verify system colors
  still show the selection and focus ring.
- Select a date and then a second endpoint rapidly. Only the new paw pad
  and its two toe pairs should move. Check the number, cell bounds and focus.
  The previous paw must settle immediately. Weekly dates generated from the
  same tap keep their repeat feedback without extra paw presses.
- Check the [interaction plan](loop/interaction-motion.md). The local Chromium
  and WebKit checks cover the following behaviors. Rapid additions leave
  only the newest paw moving. A change to reduced motion cancels the response,
  and forgetting dogs in another tab silently updates the count and price.
- Start a weekly stay and add a weekday. Only newly selected open dates in view
  ripple, in order. Removing a weekday (even after skipping a day and reducing
  the group size) and paging the month add no new cues.
  Fill a date between selection and Continue. Check that the retry moves focus
  to the plain Request Your Stay heading without adding an animation. Verify
  keyboard navigation. An incomplete save stays quiet, saving
  or replacing settings shows one heart, and forgetting them shows none.
  Repeat the booking with reduced motion and confirm both cues are absent.
- Use document coordinates for the calendar because focusing a button may
  scroll the viewport. Hold a press near the edge of a carousel control and
  verify that its entire hit area remains available through release.
- Exercise a fresh request only on loopback. Verify the brief marks leave no
  layout or accessibility change. The heading still describes a pending
  request. Live checks stop before submission.

## Returning Customers

- Run `npm run test:paths -- lib/saved-booking-details.test.ts lib/booking-handoff.test.ts`
  and the full booking and accessibility gates. See the [research, choices
  and privacy boundaries](loop/returning-customers.md).
- Create a two-dog request on loopback. Confirm nothing was remembered
  automatically. Select Save for Next Time, reload and choose Book Again.
  Verify only the count, weights and crate answers return. Require new dates,
  times, names, a fresh stay check and an explicit request. Verify editing
  an answer does not change the stored group without a replacement action.
- Check the two-tab Forget flow, including a pending availability response
  and a previously open save confirmation. Verify no personal data was
  imported from either earlier browser record. Check expired and blocked
  storage. Test the Rover popup using a local interception.
- Check the selected Book Again button against its solid background. Both
  widths must keep the label readable. Verify 44 px saved-dog label targets.

## Booking Emails

- Run `npm run test:booking` on Linux to compare the [26 booking email screenshots](loop/booking-ci.md#booking-email-screenshots).
  Verify the admin request shows dog details, handoff windows, availability
  and the specific request link. Verify the guest approval shows exact
  times, a calendar link and the correct total. Check both one-time and
  recurring care. Never Ends quotes a weekly payment.
- Verify no payment request on complimentary care, quote later, a time
  update, a decline or a cancellation. Check the updated handoff times,
  alternative dates link on decline and removal guidance on cancellation.
  Only the isolated test provider receives these messages. Real inbox
  rendering and delivery are outside this screenshot suite.

## Customer Booking Screens

- Run `npm run test:booking` on Linux to compare the [48 booking screenshots](loop/booking-ci.md#customer-booking-screenshots).
  Check both widths from the empty calendar through the pending receipt.
  The two-dog series costs $320 for eight visits, $280 after skipping one,
  and $80 per week with Never Ends. Verify the full stay and both handoff times.
- Check the default text request, the three-dog maximum, saved details,
  removing the middle dog and changing dates. A new capacity conflict must
  preserve profiles and disable submission. Verify Nextdoor keeps the estimate,
  Rover shows its own handoff and the other methods each create a pending receipt.
- Initial phone screenshots exposed a focus outline touching the expanded dates
  and a clipped follow-up reference. Keep a 4 px clearance below the summary
  and check that the message fits without scrolling at both tested sizes.
  An initial shared spacing rule also shifted the admin booking queue by 8 px.
  Keep the spacing scoped to customer bookings and compare the existing admin images.
- The initial Linux comparison overlaid the sticky header on 25 booking
  screenshots. Check its visibility before capture and restore it afterward.
  Keep the original reference images and pixel thresholds for this retest.

## Admin Booking and Care Calendar

- Run `npm run test:booking` on Linux to compare 17 [admin screenshots](loop/booking-ci.md#admin-coverage).
  At 390 and 1440 px, check the overlapping boarding bars, open counts,
  agenda, drive, single-visit and capacity forms, booking queue, confirmation
  preview, approval and decline buttons, approved edits and declined follow-up.
  On the phone, bring the calendar into view before scrolling across to Sunday.
  The calendar grid may scroll horizontally. The page must stay centered
  without horizontal overflow. The first phone capture split the date in
  the capacity heading after the month. Verify the whole date stays on one line.

- Run `npm run test:booking` with the [isolated harness](loop/booking-ci.md#admin-coverage).
  Sign in, reject a bad key and sign out. Approve a two-night stay and
  check its single timeline bar, daily capacity, handoffs and decision email.
  Deny a daycare request and check that another open tab cannot approve it.
  A lost spot before approval must leave the request pending.
- Move the second weekly visit and inspect all three instance writes and
  both adjacent weeks. Test a skip, a full date, a conflicting date and an
  interrupted pickup sync. A retry must write only the missing pickup.
  Verify capacity overrides, drives and private obligations independently.
- Run `npm run test:accessibility` for admin keyboard and axe checks. A first
  Windows scan reached Operations before the streamed title arrived. The
  shared scan now requires the site title before running axe. The visit
  checks match Drop-Off exactly to distinguish it from the drive button.
  WebKit originally lost its signed-in session on HTTP navigation. Run
  `npm run test:browsers` to exercise the Secure cookie over local HTTPS.

## Automated Booking Releases

- The isolated CI branch deliberately left the dog counter enabled at the
  limit. Playwright rejected it. Axe also detected a visible-label mismatch
  on the original calendar. Both failures blocked production assignment in
  [the negative run](https://github.com/alexandergshaw/dog-sitting-website/actions/runs/51679433727).
  The deployed domain retained its earlier revision during the probe.
- The calendar now announces the year first, keeping the day and spot count
  together in visual order. Recheck with `npm run test:accessibility`. Each
  scan starts at the top of the page. Separate hit tests center the carousel
  and Add Another Dog controls to distinguish obstruction from scroll position.
- Follow [the booking release checks](loop/booking-ci.md) for the required
  Playwright, Linux, extended reader and post-deploy workflows.
- On Ubuntu 24.04, Orca read the spin button's name but omitted its
  description. The accessible name now includes the 20-pound maximum.
  `npm run test:orca` checks the spoken limit between the name of the
  weight field and the terms on the request button.

## Spoken Booking and Dog Limits

- Use Orca with headed Chromium. Tab from Check Availability, select
  daycare and increase the dog count. On the original version, speech
  stopped at “Add a Dog” and dates began with two adjacent numbers.
  Listen for the changed count, maximum, one full date and available
  spots. Check Continue announces the estimate. Request Your Stay
  should give service, dates, times, dogs and price. Check the weight
  limit, method descriptions and the decision and payment instructions.
  Exercise the phone error and pending receipt only with simulated
  providers. Keep production checks to navigation and availability reads.
- Run `npm run test:paths -- lib/booking-date-check.test.ts lib/availability.test.ts`.
  Check shared and separate defaults, explicit overrides, pickup day,
  intervening closed days and recurring visits through week eight.
  In Chrome, try both dog controls at capacity. Switch to a lower
  service limit without losing names. Change capacity during the details
  step and try to add a dog. Both the maximum and the conflict message
  must reflect the lowest fresh opening. Keep focus in the form, allow
  removal or date edits and prevent sending an oversized request.
  Return to Edit Dates and Times. Check the same date still shows the
  fresh capacity, and that Plus and Continue remain unavailable until
  the selected dogs fit on every required day.

## Enlarged Text and Calendar Focus

- In Chrome on the local production build, 31 widths from 320 to 1520 px
  at 100%, 125%, 150%, 175% and 200% root text fit without horizontal
  page scrolling. At 320 px and 200%, the original page measured 443 px
  across. Verify the wordmark, headings, booking links and footer are
  readable. At 320 × 600 the enlarged header scrolls away. Restore the
  default text size and confirm the header sticks and links clear it.
- In an isolated calendar, use a blocked boarding range with an alternative
  and a weekly daycare series with one unavailable visit. Activate the
  suggested dates, Clear Dates, Skip and Restore with Enter and Space.
  Check that the updated Calendar Guidance group has visible focus,
  including after a delayed response. Inspect the accessibility tree after
  Restore. The focused group's description must give the affected date
  and reason, such as “Sep 2 is full.” Tab should reach the next available
  action or date field. Shift+Tab should return to the calendar. Repeat
  with Retry Availability after a failed month lookup. A background
  refresh alone must leave focus on the guest's current field.

## Request Your Stay — Side Summary

- On the local production build, check 320, 390, 768, 948 and 1280 px.
  Text, Email, Nextdoor and Rover fit on one row in that order. Text starts
  selected on a fresh visit and after starting over from a receipt via
  Request Another Booking or a service link. Choose Email, edit the dates
  and check that Email remains selected. A restored Rover handoff stays
  on Rover. Inspect each logo, selected check, arrow-key navigation and
  focus. On desktop confirm the summary sits beside the fields without
  overlap. On phones confirm the dates come first and the estimate sits
  above the final action. Check a long weekday and date at 320 px.
  Repeat with enlarged text. In exceptionally narrow space the methods
  reflow onto two rows in the same order. The weight unit must stay clear
  of the input value in either writing direction.
- Edit dates and times, reuse or forget saved details, change the dog count
  in place, check the 20 lb field limit and a capacity conflict. Verify
  multi-dog prices, boarding, finite and never-ending weekly daycare,
  including the expandable visit dates and the per-week estimate.
- Submit Email, Text and Nextdoor against isolated providers only. Check
  one pending request per submission, follow-up links and references.
  Rover has a copy fallback, no contact fields and no local quote. Return to
  the original tab and check the in-memory form survives. Verify the deployed form using
  availability reads only.

## Choose Care and Booking Hours

- At 768, 948 and 1280 px, check a centered Choose Care card. Service
  controls come first, then the full-width month, then paired dates and
  times. The estimate and Continue share the final row. Check
  the edges of the dog count and frequency controls against the buttons
  above. At 320 and 390 px keep the phone layout. Check enlarged text too.
- Verify both appointment selectors offer 57 quarter-hour choices from
  6:30 AM through 8:30 PM Omaha time by default. Under Admin > Calendar
  > Drop-Off and Pickup Hours, set different ranges in isolated storage.
  Confirm both services use the saved hours and existing stays keep their
  times. Check signed-out, inverted and stale edits. New requests start
  with blank times, including those using Book Again.
  Recheck a request after an admin change before creating a booking or
  sending a message. Use read-only availability checks on production.
- Before entering times, change the dog count and check the paw count,
  insufficient slots and inline hints. Try a full day between open dates
  and apply the suggested stay. For a weekly series skip a conflict and
  restore it. Check typed dates, unloaded months and edits to a pending
  check. Continue still verifies the full stay before showing dog fields.
  Verify the two frequency icons and the plain nightly rate in both
  service listings and in the estimate.
- Select Repeat Weekly with the keyboard. Verify Repeat On, all seven days
  and Never Ends are above the month, and disappear for One-Time and
  Boarding. A repeating schedule has separate date and time rows. Never Ends
  has no end date input. Return to a finite series and check its dates.
- Check handoff date and time pairs for boarding and one-time daycare,
  month navigation, slot counts, selected ranges, fresh times, dog count
  and full-stay conflicts in the browser. Use isolated providers to submit.
  Check the same layout and signed-out admin boundary read-only on production.

## Dates and times in one step

- At 320, 390, 768 and 1280 px, check both daycare modes. One-Time and Repeat
  Weekly sit side by side under Doggy Daycare. Their combined outer edges
  match that button. Both labels fit and neither extends under Boarding.
  Compare all four corner radii of each frequency button with Doggy Daycare
  and verify there is a small gap between them.
- Select drop-off and pickup in 15-minute increments alongside the dates.
  Check the full stay before collecting dog details. The next step shows
  the chosen times and provides Edit Dates & Times. Check that editing dates
  retains the times and dog details, and that changing dog count keeps both.
- The booking-handoff tests cover direct channels, the optional date-only
  Rover route, same-day pickup order, boarding across midnight, elapsed
  drop-offs, recurring visits and Omaha clock changes. Book Again leaves
  times empty. Request Another Booking clears the previous dates and times.
- Verify that a submitted test request carries both times and that the live
  calendar renders both controls without submitting a production request.
- Follow both service links before hydration and after the page is ready.
  After an early click, switch services in the calendar, then follow the
  original link again. Verify the requested service and its date labels.
  At 320 px, tap Book Again from a focused date field and confirm the sticky
  total stays clear through pointer release.

## Photo confirmations for approved stays

- The 40 focused Vitest cases in booking-requests, booking-payment and
  booking-calendar-email passed, along with TypeScript and scoped ESLint.
  The guest HTML now shows George and Milo, separate handoff rows, a
  full-width calendar action with the dates, and a Venmo wordmark beside the payment
  prompt when a positive amount was approved. The payment recipient, amount,
  calendar destination and attachment are unchanged. New confirmations and
  updates show only the exact drop-off and pickup times in HTML and plain text.
  The admin preview still shows each appointment above its one-hour window.
  Calendar events retain the full hour in Omaha time. Retries of previously
  attempted deliveries keep their original message, including any windows.
- The guest email uses Georgia with a serif fallback, 16px body text and a
  left-aligned 24px greeting. Keep the masthead to the paw and site name.
  Put the service and dates in the inbox preview. Align dates, times, total
  and booking reference with the right button edge. Labels and the signature
  line up with the left button edge. Check that labels, footers and buttons
  use the body size and all text uses the same ink except the white payment
  button lettering. Long totals use the smaller size to stay on one line.
- Tests include overnight dates, recurring windows crossing midnight, escaped
  dog names and owner notes, updates, and a retry that began on the preceding
  layout. A decline or cancellation omits the photo. These are simulated
  messages. Rendering in individual native inboxes can vary.
- The photo banner uses the owner's approved George and Milo chair photo.
  The white wordmark comes from the [Venmo brand kit](https://venmo.com/about/brand).

## Booking reply buttons

- The booking-requests, booking-payment and booking-calendar-email suites
  passed 33 tests. The calendar link stays with the handoff dates and the
  Venmo link stays with the approved amount. Each clickable label includes
  its own decorative PNG. Both plain-text links and the calendar attachment
  retain their original destinations and content.
- Rendered mock confirmations for boarding, multiple visits and weekly care
  passed keyboard and layout checks at 320, 390 and 640 CSS pixels. Short
  labels wrapped unnecessarily on the first pass. The corrected text width
  accounts for the icon, padding and gap. Long weekly labels can still wrap.
- The calendar button downloads the signed calendar file. The Google Calendar
  icon does not change the destination. No customer email or payment was sent.
  Inbox behavior in native email clients remains unverified.
- Source artwork is the [Google Calendar product icon](https://www.gstatic.com/images/branding/product/2x/calendar_2020q4_48dp.png)
  and [Venmo brand icon](https://www.paypalobjects.com/venmocmsnodeweb/brand-assets/favicons/favicon_64x64.png).
  Both images are served from the site's public email directory.

## Venmo in booking confirmations

- The focused Vitest run for booking-payment, booking-requests and
  booking-calendar-email passed all 31 cases. It checks the approved dollar
  amount in both email formats, calendar attachment, recipient, calendar
  retries, selected daycare dates, boarding nights and ongoing weekly totals.
- A time change after an accepted confirmation leaves out the payment button.
  A failed initial send followed by a time change preserves the amount and
  cautions against paying twice. Declines and cancellations omit the link.
- A desktop browser opened the correct Venmo business profile but dropped
  the price at sign-in. The email displays the amount and handle as a fallback.
  Native Venmo prefill and payment completion were not tested.

## Single visits in ongoing daycare

- The focused Vitest run for admin-schedule, booking-requests, google-calendar,
  booking-calendar-email and owner-alerts passed all 52 tests. The Next.js
  production build and nonincremental TypeScript check also passed locally.
- The provider fixture checks instance identity, concurrent changes, partial
  failure and retry, and cancellation after a move. Schedule tests cover drive
  assignments, reminders, subsequent visits and a fall-back time change.
  These checks use synthetic Google events and send no customer messages.

## Omaha Dog Den public site refresh

- The production build passed. A local HTTP smoke check verified the home,
  services, about, rates, and contact pages, robots, and sitemap. It also
  verified the email draft recipient, subject, body, and plain email link.
- The first release used seven verified dog photos and three Rover excerpts.
  The follow-up selects a new lead photo of George, four guest photos from
  Rover, individual portraits, and the exact logo from Nextdoor. It labels
  the three attributed Rover review summaries as summaries.
- ESLint passed for the changed application files. Browser layout and live
  email delivery were outside the checks completed in this environment.

The follow-up restores crawl exclusions for the API, verifies focusable skip
targets across the site, labels the contact landmark, and retires the unused
booking endpoint in favor of the public email contact.

Services, Rates, Availability, About, and Contact share one page. Previous
page URLs redirect to their matching sections. The contact form requires one
message and opens an email draft. The calendar distinguishes a confirmed zero
from an unknown date and reads aggregate counts from a server-side feed when
one is configured.

## Keyless Google Calendar credentials

The focused Calendar tests exercise the Vercel identity token supplier, the
Google Calendar OAuth scope, malformed or incomplete federation settings, and
the existing JSON credential path. An independent offline SDK check verified
the Google token exchange and token reuse. Production federation and calendar
access require live verification with the calendars shared.

Confirmed Rover stays sometimes sync as timed events with matching start and
end timestamps. The availability test verifies that these stays count on their
Omaha calendar date, including at midnight, while inquiries are ignored and
invalid website booking spans still fail verification.

## Owner controls and homepage layout

The opening section contains the service descriptions and editable rates.
Availability follows it in the default order. Native fragment links keep the
bookmarked Services, Rates, Availability, About, and Contact destinations,
with smooth scrolling when reduced motion is off.

`lib/site-editor.test.ts` verifies independent daycare and boarding prices,
quote mode, rate validation, review attribution and HTTPS source links,
the required section order, separate corner settings, separate brand URLs,
and transparent pixels in the default logo.

The starter quotes are attributed to Maria G., Nirupama C., and Dina S. in
the [published Rover reviews](https://www.rover.com/members/alex-sarah-s-home-247/).

The opening photo and customer review controls are independent. Chromium
verified keyboard focus, touch swipes, wraparound, single and empty content,
and server-rendered first items with usable archive links without JavaScript.
The production calendar connection test passed for the existing website and
Rover calendars. The owner sets the capacity used to publish open slot counts.
The standing-capacity test verifies that the default applies across the rolling
booking window, Google occupancy uses the corresponding service limit, and a
saved date such as a closure takes precedence over the default.

## Booking requests, reminders, and text styles

Production Admin saved daycare at $20 per day and reread the setting without
changing the boarding price. The public homepage displayed the new daily rate.
Pricing tests cover separate billing units, exact cents, and quote-only mode.

The availability and request tests verify that a two-dog party needs two
openings on each selected date. Suggestions keep the party size, and requests
derive the count from validated dog records. Reordering the same dogs preserves
the existing request ID. Single-dog requests retain their original record shape.

The focused booking tests verify required request details, local dates derived
from the selected service and stay length, duplicate request and email behavior,
and one-hour drop-off and pickup windows for both services. The Calendar
fixture checks retiming and cancellation against the event versions and checks
that handoff events do not increase the number of dogs booked.

The reminder tests exercise both channels via fixtures, lead time, cancellation
fencing, an idempotent email retry, and uncertain SMS delivery. The typography
test verifies that only known public blocks and validated settings become CSS.
Live reminder delivery requires configured email or SMS providers and a
minute-capable scheduler.

## AGN integration fixture timing

Five imported AGN tests hit their fixture time budgets in the first unfiltered
Linux run. Idle Linux retests isolated the short timeouts on Node 22 and
Node 24. The longer cases run complete subprocess workflows. Their outer
timeouts and the affected supervisor fixture deadlines now allow those
workflows to finish on slower runners. Production policy defaults, the
individual subprocess limits, and test assertions remain in place.

## Editable Admin Schedule

The Schedule tab supports dated private obligations, including driving tasks, with
optional Omaha start and end times. It also exposes the existing Google Calendar
booking update and cancellation flow. Regression coverage includes invalid dates
and times, private-storage races, stale edits, and duplicate creates.

## Rover boarding displayed as separate handoffs

Rover's Google Calendar can represent a single booking through separate drop-off
and pickup events. The care schedule and occupancy now share the same stay
projection. Coverage includes split windows, point handoffs, mixed link schemes,
duplicate copies, repeated stays, pending requests, missing endpoints, and older
drive assignments. The schedule reads the connected Google feed and retains the
original timed handoffs.

## Business Text and Booking Google Voice Handoff

Contact exposes the verified Omaha Dog Den number using a native SMS link with
visible digits. A direct website request can include a private, optional mobile
number for booking-related texts. The authenticated booking queue lets the owner
add, correct, clear, and copy that number, and launch the business Google Voice
account. Existing conversations can open by number. For first-time conversations,
use Send New Message with the copied number. Booking texts are sent interactively
in Google Voice. The focused queue tests cover valid and malformed input, legacy
records, idempotent submission, and stale phone edits.

## Unified Booking Channels and Decisions

Email, Text Us, and Nextdoor share the same availability check and private request
queue. The direct receipt shows a reference and a clear pending state. The optional
text and Nextdoor follow-up uses the reference. Rover requests and decisions stay
within Rover and continue to use the confirmed calendar feed.

Admin can find a request by reference, review its preferred follow-up channel and
make a decision. Approval continues to write Google Calendar and email calendar
details. Decline queues an idempotent decision email without creating a calendar
event. Live channels are interactive and no SMS or Nextdoor message is sent by the
site. Tests cover channel-independent deduplication, rejecting a Rover form POST,
and retrying identical decline emails without a calendar attachment.

## Daily Capacity Carryovers

Admin Availability shows seven days of named boarding carryovers, arrivals, and
daycare alongside the open counts computed for the website. Checkout stays show
Pickup Today, and same-week or earlier-week starts remain identified as carryovers
on each day they occupy. Repeated daycare visits remain independent days. Each day
links to its capacity editor and actual handoffs. The roster stays private and
indicates incomplete source coverage.
