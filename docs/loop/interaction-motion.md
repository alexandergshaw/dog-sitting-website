# Feedback for Guest Interactions

## Goal

Help a guest see what changed while booking a stay. Reuse the site's own paw and existing controls. Let the guest move at their own speed. No motion on page load, on a timer, on scroll or simply because a field received focus. No changes to the admin tools, email, pricing, storage or request semantics.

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

The first pass already covers taps, counts, prices, photo navigation and receipts. Keep the next two responses local to a guest's decision. Keep the rest of the page still.

| Guest action | Response and acceptance criteria | Research |
| --- | --- | --- |
| Add a weekday or start a repeating stay | Turn just the newly added, available ↻ marks in reading order. Limit the gesture to five marks in the visible month, 28 ms apart, finishing within 312 ms. Keep labels, slot counts and hit targets fixed. Skip paging, passive updates and removals. | [Spectrum on choreography](https://spectrum.adobe.com/foundations/motion/choreography) and [Fluent on timing and hierarchy](https://fluent2.microsoft.design/motion/) suggest coordinating a short sequence around one change. |
| Save or replace dog settings on this device | Pop a small heart alongside the existing success text. Leave actions stationary. Ignore failures, stale data, removal and other tabs. | A [91-person controlled website study](https://iadisportal.org/digital-library/to-animate-or-not-website-interface-micro-animation-and-user-perceptions) found perceived distraction moderated design ratings. Use spare space and avoid persistent decorations or simultaneous effects on the same button. |

Keep Request Your Stay plain and still on a successful date check. No feedback delays input or the first paint of the result ([web.dev on responsiveness](https://web.dev/articles/inp)). Omit the heart where space is tight, preserve screen-reader output and respect [reduced motion](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) even mid-gesture. Verify with real browser animations, rapid re-selection, failed checks, a failed save, exact final layout, keyboard and mobile navigation. These sources inform the design. None establish a conversion lift for this site.

## George and Milo

Keep the four original drawings as still images. Place small ink marks in the same coordinate space. Only the marks animate. Never delay an action, change the dogs' posture or move a control.

| Guest action | Response | Reference |
| --- | --- | --- |
| Follow Request Care, Request Daycare or Request Boarding | After the scroll settles, Milo blinks and three strokes rise above his ears in 460 ms. | [Luckydog](https://celerart.com/case-study/luckydog) combines photographs and drawn details. [Das Futterhaus](https://www.nadineesche.de/projects/futterhaus) turns its dog toward the visitor for a greeting. |
| Follow Services or Rates | Two short lines above the daycare rope suggest a tug. Three rays follow each tail. As they settle, three small Z’s rise above the sleeping dogs. | [Nulo's design study](https://www.marcatostudio.com/work/nulo-pet-food-website) plays with a familiar object. Use a link activation here so touch and keyboard users get the same gesture. |
| Activate the daycare drawing | Replay just the tug and tail rays, 45 ms apart. George borrows Milo’s cream and Milo borrows George’s copper. A fine darker edge preserves the light strokes against oatmeal. | [ManyPets and Yatta Studio](https://yatta.studio/project/many-pets/) use tails as an expressive detail. [The Farmer’s Dog](https://motion.thefarmersdog.com/) pairs dark linework with a restrained accent palette. |
| Activate the boarding drawing | Replay just the three Z’s. Draw the letters as paths in the open space above George. Stagger them by 135 ms. | [Sleeppet](https://benchlet.com/sleeppet/) connects a deliberate goodnight action with a pet resting. [Dogtopia Omaha](https://www.dogtopia.com/omaha-northwest/dog-boarding/) distinguishes daytime play from the overnight routine. |
| Receive a new saved request | A ring at the seal leads into a small heart as the paw trail ends. Keep the decision visibly pending. No celebration on duplicate requests, errors or Rover handoffs. | [Mailchimp](https://mailchimp.com/resources/designing-the-freddie-high-five-animation-for-facebook-ads/) distinguishes submission from a later outcome. |
| Copy the follow-up message | Only a successful clipboard write triggers a 420 ms paw beside Copy Message. Keep the ordinary status text and manual fallback. | [Evernote's save feedback](https://design.google/library/evernote-ideas-action) acknowledges a completed action close to its control. |

Limit each link-triggered illustration to one introduction per page in memory. Replay buttons on the calendar, services and new receipt allow deliberate replay by tap, click, Space or Enter. Keep them out of the tab order when animation is unavailable. Leave the request links independent. Discard late arrivals after 1.4 seconds. Cancel when a guest acts again, scrolls away, hides the tab or changes the motion preference. No storage, tracking or extra image requests.

Start only transient ink on primary mouse press. An active hover can finish once.
Wait for 110 ms of actual mouse presence after movement, once per visit, since
[boundary events can also follow layout changes](https://www.w3.org/TR/pointerevents3/#boundary-events-caused-by-layout-changes).
This timing is a local design choice. Touch keeps normal tap and scroll because
[pointer entry can result from contact](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerenter_event).
Keep [cancellable activation](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html)
for every business action. Replaying the heart cannot send a message,
repeat the paw trail, change the pending decision or replay a duplicate receipt.

## Calendar selections

Use the tilted paw with an upright date in cream on classic caramel. A one-day visit gets one print. For a continuous stay, mark only the start and end. Shade all interior cells and keep the text legible across row and month breaks. Weekly visits are separate selections with a repeat indicator. Preserve the existing labels and pressed state, including skipped visits. In forced colors, use the system highlight with readable text.

[Airbnb’s date picker theme](https://github.com/airbnb/react-dates/blob/master/src/theme/DefaultTheme.js#L99-L119) treats the interval differently from its endpoints. [Accor’s date picker](https://design.accor.com/latest/web/core-components/date-picker/ai-content-FElk7gzF) emphasizes additional cues beyond color and the ability to type a date. These choices preserve both the range and the individual date inputs.

### A paw pressing into the calendar

[Native Animation’s booking-range example](https://nativeanimation.com/animations/date-range-picker) uses light compression when a visitor presses a date. [Atlassian](https://atlassian.design/foundations/motion/applying-motion) suggests 150 ms for a pressed highlight. [Fluent](https://fluent2.microsoft.design/motion) relates duration to the size and travel of the element. Keep this response local and quick.

On a newly selected date, press the pad for 150 ms. Let the two middle toes tuck in and lift, then the outer two 32 ms later. At 214 ms the print has settled. The number, focus ring, button and range stay fixed. This timing is a design choice. Keyboard and touch share the same behavior. Only the date the guest activated gets a moving paw, even when they add a series. Existing repeat marks acknowledge the other dates. A later edit cancels the previous gesture. Keep month paging, typed dates, removed dates, forced colors and reduced motion quiet.

## Verification plan

Use the existing synthetic booking server. Exercise pointer and keyboard paths at phone and desktop widths. Observe the browser's real animation requests rather than sleeping for a frame. Check first paint, repeated input, disabled controls, reduced motion and changes to that preference, immediate totals, focus, successful requests and receipt cleanup. Keep the established reduced-motion screenshot comparisons and axe scans in place. Verify the public revision and read-only flow on both widths. Submit requests only in isolated tests.

These durations and gestures are design choices for this site. Their impact on booking completion has not been measured.
