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
and the IAM Service Account Credentials API in a Google Cloud project. Create a
dedicated service account. Use [Vercel’s Google federation setup](https://vercel.com/docs/oidc/gcp)
to configure a provider with Google’s default audience and Vercel’s team issuer. Restrict
the provider and the account’s **Workload Identity User** grant to this
project’s production deployment identity. Set these server-only variables in
Vercel production and redeploy:

- `DOG_DEN_GOOGLE_SERVICE_EMAIL` is the dedicated service account email.
- `DOG_DEN_GOOGLE_WORKLOAD_AUDIENCE` is the Google provider resource name in the
  format `//iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL/providers/PROVIDER`.

Existing installations can continue using the sensitive
`DOG_DEN_GOOGLE_SERVICE_ACCOUNT` JSON variable. Share a private booking calendar
with the service account and grant **Make Changes to Events**. For a separate
Rover calendar, grant **See All Event Details**.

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

### Booking Requests and Owner Alerts

Visitors pick a service and an open date, then enter their dog’s details,
stay length, Omaha drop-off and pickup times, and a reply address. The private
queue keeps a request even if notification delivery is unavailable. Approval
adds the drop-off and pickup windows to Google Calendar. Each extends from
30 minutes before to 30 minutes after the selected time. Use **Admin → Bookings**
to adjust those times or cancel an approved booking.

Set `RESEND_API_KEY` and `DOG_DEN_BOOKING_FROM` (a verified sender) to deliver
new request emails. `DOG_DEN_BOOKING_TO` can override the public contact address
as the recipient. The email uses the visitor’s address for replies.

For reminders, set preferences and lead time in **Admin → Alerts**. Email
reminders use the same Resend settings. Text reminders use
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_MESSAGING_SERVICE_SID`.
Call `GET /api/owner-alerts` every minute from a scheduler with
`Authorization: Bearer <DOG_DEN_ALERT_JOB_SECRET>`. Keep the secret in server
configuration and use at least 32 characters. Scheduler cadence controls
reminder precision. Reminders are attempted only for approved future drop-offs.

**Admin → Operations** shows booking exceptions, the latest reminder-job
heartbeat, and owner delivery tests. A provider’s acceptance is recorded
separately from delivery. Twilio delivery status is available with the existing
Messaging Service credentials. Set the optional `DOG_DEN_RESEND_STATUS_KEY`
to a server-only Resend key with email read access for email delivery status.

Vercel invokes the daily briefing at 12:00 and 13:00 UTC. Only the invocation
in the 7:00–7:59 AM Omaha window can send, with one attempt per Omaha date.
Set the sensitive Vercel `CRON_SECRET` before deploying. The briefing goes
to the saved owner email, skips quiet days, and can be paused in Admin → Alerts.
These two daily checks are separate from the existing minute reminder scheduler.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
