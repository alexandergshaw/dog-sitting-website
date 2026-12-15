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

## Website Admin

Connect a private Vercel Blob store to the project. Use its injected
`BLOB_STORE_ID` and Vercel OIDC token, or use `BLOB_READ_WRITE_TOKEN` for a private
development store. Keep the production store and owner access key out of preview
environments. Set the server-only production variable `DOG_DEN_ADMIN_ACCESS_KEY`
to a 32-byte base64url key generated with:

```sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Redeploy and sign in at `/admin` with that key. To revoke existing sessions,
replace the key and redeploy.

- **Availability** lets you set totals and booked counts for a date or date
  range. Use a shared limit or separate daycare and boarding limits. The public
  calendar shows remaining slots for the current and next two Omaha months.
  Unknown dates prompt an email inquiry, and zero means the service is full.
- **Photos** accepts JPEG, PNG and WebP. After uploading, choose the hero,
  George and Milo photos and which images appear in the guest gallery. Save
  those selections to update the public page. Uploaded images are resized and
  saved without their original metadata.

### Google Calendar and Booking Approval

Enable the [Google Calendar API](https://developers.google.com/workspace/calendar/api/guides/overview)
in a Google Cloud project. Create a dedicated service account and add its JSON
credential to the Vercel production environment as a sensitive
`DOG_DEN_GOOGLE_SERVICE_ACCOUNT` variable. Redeploy. Share a private Google
Calendar with that account and grant **Make Changes to Events**. For a separate
Rover calendar, grant **See All Event Details**. The account only needs access
to the calendars this site uses.

In **Admin → Google Calendar**, enter the website bookings calendar ID and the
optional calendar ID receiving Rover events. Enter the same ID twice if Rover
syncs into the bookings calendar. Save to test the connection. Continue setting
capacity in **Availability**. When Google is connected, manual booked counts
should include only bookings kept outside Google Calendar.

Visitors can request dates with available slots. Open **Admin → Bookings** to
approve or decline a request. Approval checks the selected dates again and
writes an all-day entry with the service and number of dogs to Google Calendar.
The last day of care is included. Customer email remains in the private admin
queue. Reply to the customer manually from the address shown on their request.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
