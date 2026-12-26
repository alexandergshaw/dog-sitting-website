# Returning Customers

## Decision

Offer one optional Book Again shortcut on the same browser. Keep guest booking
available without it. The shortcut carries the number of dogs, each weight
and each crate-training answer. It cannot identify a returning customer or
retrieve a previous stay. Never treat possession of a browser as proof of
identity.

## Research and tradeoffs

| Question | Evidence and decision |
| --- | --- |
| Where should the shortcut appear? | [Rover’s rebooking flow](https://support.rover.com/hc/en-us/articles/208406613-How-do-I-rebook-with-a-sitter-or-dog-walker) gives returning guests a distinct entry point while requiring a fresh request. Show Book Again above Choose Care only when a valid preset exists. Keep dates and schedule choices fresh and verify the entire stay. |
| When should we ask? | [Baymard’s checkout research](https://baymard.com/research-articles/delayed-account-creation) identifies friction when optional enrollment competes with checkout. Apply that finding cautiously to booking. Put the prominent opt-in after the request, with a collapsed control on the dog form for people who want it earlier. No enrollment, preselected consent or automatic saving. |
| What is worth retaining? | The [FTC’s security guidance](https://www.ftc.gov/business-guidance/resources/start-security-guide-business) and [W3C privacy principles](https://www.w3.org/TR/privacy-principles/) favor limiting collection and retention. Count, weight and crate status can reduce entry without retaining contact details, dog names or a pattern of absences. Thirty days is a product choice for frequent guests, not a legal retention period. |
| Why avoid a lookup by email or a booking link? | Email lookup without verification could expose someone else’s stay. A reusable private URL may be forwarded or saved in history. [OWASP’s URL guidance](https://owasp.org/www-community/vulnerabilities/Information_exposure_through_query_strings_in_url) describes how parameters can leak. The shortcut adds no URL data, server profile, tracking identifier, account or cross-device matching. |
| Why keep the contact fields? | [Web.dev’s autofill guide](https://web.dev/learn/forms/autofill) covers standard contact fields. The browser can offer email and telephone entries according to the guest’s settings. We do not copy them into the shortcut. [W3C’s redundant entry guidance](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) distinguishes in-progress edits from cross-session storage. Keep in-flight answers available while editing dates. |
| How can customers check a past answer? | [GOV.UK’s check answers pattern](https://design-system.service.gov.uk/patterns/check-answers/) supports reviewing and changing answers. Show editable weight and crate fields after the usual availability check. Require the guest to enter dog names and explicitly send the request. A smaller group can choose individual dogs by their weight and crate answer. |
| What about shared devices? | [OWASP’s HTML5 guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) warns that local scripts and people with browser access can read saved values. Explain that exposure before saving. Keep identities and schedules out of both persistent stores. Provide Forget without requiring a new request. |

## Implementation and acceptance plan

1. Save only after a click. Project each dog into a numeric weight from 0.1
   to 20 lb, in tenths, and a boolean crate flag. Derive count from the array.
   Store one group at `omaha-dog-den:saved-dogs:v2`. A later explicit save
   replaces it. No service, times, dates, frequency, name, free text, email,
   phone, payment details, reference or custom identifier goes into the record.
2. Expire at the start of the 30th UTC day after saving. This coarse day avoids
   preserving a precise event time. Reads do not extend it. [Browser storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)
   has no built-in expiry. Enforce the cutoff on access, on an open-page timer
   and when returning to the tab. A closed or blocked browser cannot be cleaned
   remotely. Check [changes from other tabs](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event).
3. Discard malformed values. On page access remove the older saved-details
   and tab draft keys without importing their contents. Leave unrelated data
   alone. If storage is unavailable, allow a normal request. A failure to save
   or forget must be visible. An already edited working form remains editable.
4. Book Again applies a count only on request. Verify availability for the
   dates and count, then read the preset again and fill blank dog answers.
   Never reuse an approval, old price or calendar event. Edits do not silently
   change the preset. Keep the reference message and profile handoff separate.
   Rover opens in a new tab with a manual link fallback. No tab draft is saved.
5. Test a shared browser, new sessions, all request channels, storage errors,
   changed availability, duplicate dogs, skipped or malformed values, expiry,
   replacement and deletion. Inspect mobile and desktop screenshots and test
   with keyboard and axe. Use synthetic deliveries only.

## Boundaries

A shared browser can still reveal the saved dog settings. Browser autofill,
history, clipboard and external apps are controlled separately. These settings
are optional and are not a private vault. Forget affects the shortcut only.
Sending a booking still transmits the details required for the request,
approval, notifications and calendar handling. The shortcut does not change
the retention of those operational records. This is a design decision, not a
guarantee of anonymity or legal compliance.
