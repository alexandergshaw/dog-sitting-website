# Regression record

Record verified application behavior here as the site changes. Include the
scenario, the command or observation that checked it, and any coverage gaps.

## Omaha Dog Den public site refresh

- The production build passed. A local HTTP smoke check verified the home,
  services, about, rates, and contact pages, robots, and sitemap. It also
  verified the email draft recipient, subject, body, and plain email link.
- All seven dog photos decoded from the built site. The Rover profiles
  identify George and Milo. The Rover business gallery supplies the shared
  portrait and guest photos, and the Nextdoor business gallery supplies
  Milo’s portrait. The three displayed review excerpts come from Rover.
- ESLint passed for the changed application files. Browser layout and live
  email delivery were outside the checks completed in this environment.
