# Feedback for Guest Interactions

## Goal

Help a guest see what changed while booking a stay. Reuse the site's own ink-blue paw and existing controls. Let the guest move at their own speed. No motion on page load, on a timer, on scroll or simply because a field received focus. No changes to the admin tools, email, pricing, storage or request semantics.

## Research and decisions

| Evidence | Design decision |
| --- | --- |
| Nielsen Norman Group on [purpose](https://www.nngroup.com/articles/animation-purpose-ux/) and [duration](https://www.nngroup.com/articles/animation-duration/) | Direct attention to the result of the action. Keep the calendar still when an individual date is selected. Keep fields under the user's fingers, especially while editing a group of dogs. |
| [Atlassian's motion guidance](https://atlassian.design/foundations/motion/applying-motion) and [Adobe Spectrum](https://spectrum.adobe.com/foundations/motion/motion-fundamentals) | Use shorter responses for repeated choices. Keep focus and numbers immediate. Avoid counters that tick through invented prices. |
| [IBM Carbon](https://carbondesignsystem.com/elements/motion/overview/) distinguishes productive and expressive motion | Save the most expressive moment for the server's receipt of a new request. Three small alternating paw prints echo the dog counter. A request is still pending approval. Never celebrate a duplicate, a validation failure, opening an app or an unsuccessful copy. |
| [W3C animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) and [technique C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39) | Start from a fully usable static interface. Require an explicit no-preference match, respond to setting changes, maintain focus and live-region text, and hide decorative marks from screen readers. |
| [Rendering costs](https://web.dev/articles/animations-guide), [Element.animate](https://developer.mozilla.org/en-US/docs/Web/API/Element/animate) and [cancellation](https://developer.mozilla.org/en-US/docs/Web/API/Animation/cancel) | Use transform and opacity on small targets. Replace any unfinished response on the same element. No animation library, measurement loop or timer to unlock the next action. |

## Interaction plan

1. When a guest browses a photo or review, keep the buttons fixed. Signal the direction of travel with a short reveal. Keep vertical touch scrolling and the existing live announcements.
2. In Choose Care, distinguish the selected service or weekly mode, give the touched day a small tap, and let the clock acknowledge a new time. Only the last paw should move as the count changes. Let the final dollar amount settle immediately.
3. In Request Your Stay, acknowledge request-method changes, crate choices, group edits and saving. Keep typing, errors and focus quiet. Preserve external links, the copy fallback and existing disabled states.
4. On a newly received request only, leave a short trail beside the heading. Keep every word readable at narrow widths, zoom and custom text sizes.

## Second pass · feedback during a booking

The first pass already covers taps, counts, prices, photo navigation and receipts. Keep the next three responses local to a guest's decision. Keep the rest of the page still.

| Guest action | Response and acceptance criteria | Research |
| --- | --- | --- |
| Add a weekday or start a repeating stay | Turn just the newly added, available ↻ marks in reading order. Limit the gesture to five marks in the visible month, 28 ms apart, finishing within 312 ms. Keep labels, slot counts and hit targets fixed. Skip paging, passive updates and removals. | [Spectrum on choreography](https://spectrum.adobe.com/foundations/motion/choreography) and [Fluent on timing and hierarchy](https://fluent2.microsoft.design/motion/) suggest coordinating a short sequence around one change. |
| Move past a successful availability check | Let a floppy-eared pup peek up and tilt its head beside Request Your Stay. Keep focus and the summary immediate. Suppress the pup on failures, edits within the step and the receipt. | [Carbon's expressive motion](https://carbondesignsystem.com/elements/motion/overview/) suits an occasional milestone. [Delight by Motion](https://www.tzec.com/files/delight-by-motion-animation-and-microinteractions.pdf) discusses giving everyday actions personality. A friendly greeting here leaves the existing paw trail for a received request. |
| Save or replace dog settings on this device | Pop a small heart alongside the existing success text. Leave actions stationary. Ignore failures, stale data, removal and other tabs. | A [91-person controlled website study](https://iadisportal.org/digital-library/to-animate-or-not-website-interface-micro-animation-and-user-perceptions) found perceived distraction moderated design ratings. Use spare space and avoid persistent decorations or simultaneous effects on the same button. |

No feedback delays input or the first paint of the result ([web.dev on responsiveness](https://web.dev/articles/inp)). The puppy and heart are original, noninteractive ink drawings. Omit them where space is tight, preserve screen-reader output and respect [reduced motion](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) even mid-gesture. Verify with real browser animations, rapid re-selection, failed checks, a failed save, exact final layout, keyboard and mobile navigation. These sources inform the design. None establish a conversion lift for this site.

## Verification plan

Use the existing synthetic booking server. Exercise pointer and keyboard paths at phone and desktop widths. Observe the browser's real animation requests rather than sleeping for a frame. Check first paint, repeated input, disabled controls, reduced motion and changes to that preference, immediate totals, focus, successful requests and receipt cleanup. Keep the established reduced-motion screenshot comparisons and axe scans in place. Verify the public revision and read-only flow on both widths. Submit requests only in isolated tests.

These durations and gestures are design choices for this site. Their impact on booking completion has not been measured.
