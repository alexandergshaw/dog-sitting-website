This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Development loop

See [the development loop](docs/DEV_LOOP.md) for repository checks, independent
review, and delivery evidence. After installing dependencies, run
`npm run loop -- demo <new-directory>` to try the workflow offline.

## Availability Calendar

Set the server-only `DOG_DEN_SLOT_FEED_URL` to the HTTPS endpoint for an
authoritative feed of aggregate openings. The feed returns a `validUntil`
timestamp and an `openSlots` object keyed by Elkhorn calendar date. Each entry
is the number of remaining openings for that date. An explicit zero shows a
full day, and an omitted date invites the visitor to ask by email.

The site publishes the counts and keeps the feed URL on the server. An expired
or unavailable feed falls back to email inquiries. Configure the feed from
the booking system that knows your real capacity and includes direct bookings.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
