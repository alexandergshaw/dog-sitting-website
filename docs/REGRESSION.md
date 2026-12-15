# Regression record

Record verified application behavior here as the site changes. Include the
scenario, the command or observation that checked it, and any coverage gaps.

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
