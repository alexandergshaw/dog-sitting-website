import { bookingDateWithYear, omahaToday } from "./availability";
import { bookingReference } from "./booking-channels";
import { bookingDogNames, confirmationWindow, handoffWindow, omahaTimeZone, type BookingDetails } from "./booking-details";
import { escapeHtml as html, type EmailBlock } from "./booking-email-template";
import { paymentSummary, venmoHandle } from "./booking-payment";
import type { BookingRequest } from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { siteName, siteUrl } from "./site";
import { defaultMark } from "./site-brand";

const clock = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", minute: "2-digit" });
const table = 'role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"';
const rule = "1px solid #dce1e6";

function handoffRow(label: string, time: string, request: BookingRequest) {
  const window = handoffWindow(time);
  const start = new Date(window.start);
  const end = new Date(window.end);
  const scheduled = time.slice(0, 10);
  const showDate = !request.visits && request.first !== request.last;
  let value = (showDate ? html(bookingDateWithYear(scheduled)) + "<br>" : "") + html(clock.formatRange(start, end));
  if (omahaToday(start) !== omahaToday(end)) {
    // Relative day labels apply to every visit, including dates after the first week.
    const from = clock.format(start) + (omahaToday(start) < scheduled ? " (previous day)" : "");
    const to = clock.format(end) + (omahaToday(end) > scheduled ? " (next day)" : "");
    value = html(request.visits ? from + " – " + to : confirmationWindow(time));
  }
  return `<tr>
    <td style="padding:5px 10px 5px 0;color:#56697c;vertical-align:top;white-space:nowrap;">${label}</td>
    <td align="right" style="padding:5px 0;font-weight:bold;">${value}</td>
  </tr>`;
}

function calendarButton(action: EmailBlock["action"]) {
  if (!action) return "";
  return `<a href="${html(action.url)}" style="display:block;background:#ffffff;padding:10px 8px;border:1px solid #c4d0df;border-radius:8px;color:#193a61;font-size:15px;font-weight:bold;line-height:24px;text-align:center;text-decoration:none;">
    <img src="${siteUrl}/email/google-calendar.png" alt="" width="22" height="22" style="vertical-align:middle;border:0;margin:-3px 9px 0 0;">${html(action.label)}</a>`;
}

function paymentSection(request: BookingRequest, payment?: EmailBlock) {
  const email = request.confirmationEmail;
  if (!payment || email?.totalCents === undefined) {
    return email?.change === "updated" ? "" :
      `<p style="margin:18px 0 0;">We’ll email you about the ${request.ongoing ? "weekly rate" : "final total"} and payment.</p>`;
  }
  const { label, amount, notices } = paymentSummary(email.totalCents, Boolean(request.ongoing), email.change === "updated");
  const action = payment.action;
  return `<div role="group" aria-label="${html(label + " · " + amount)}" style="padding-top:18px;">
    <table ${table}><tr>
      <td style="padding-right:8px;font-size:17px;font-weight:bold;">${label}${action ?
        `<br><span style="color:#56697c;font-size:14px;font-weight:normal;">@${venmoHandle}</span>` : ""}</td>
      <td align="right" style="font-size:${amount.length > 9 ? 18 : 26}px;font-weight:bold;letter-spacing:-.7px;">${amount}</td>
    </tr></table>
    ${notices.map(line => `<p style="margin:8px 0 0;font-size:14px;">${html(line)}</p>`).join("")}
    ${action ? `<a href="${html(action.url)}" aria-label="${html(action.label)}" style="display:block;margin-top:14px;padding:13px 10px;background:#164f88;border-radius:8px;color:white;text-decoration:none;text-align:center;font-size:16px;font-weight:bold;line-height:24px;">
      Pay with <img src="${siteUrl}/email/venmo-white.png" alt="Venmo" width="80" height="15" style="border:0;vertical-align:middle;margin:-2px 0 0 4px;color:white;font:bold 15px Arial,sans-serif;"></a>` : ""}
  </div>`;
}

export function guestConfirmationHtml({ request, details, dates, calendarAction, payment }: {
  request: BookingRequest; details: BookingDetails; dates: string; calendarAction?: EmailBlock["action"]; payment?: EmailBlock;
}) {
  const email = request.confirmationEmail;
  const updated = email?.change === "updated";
  const title = updated ? "Booking Updated for " + bookingDogNames(details) : "See You Soon, " + bookingDogNames(details) + "!";
  const summary = serviceLabel[request.service] + (updated ? " updated" : " confirmed") + " · " + dates;
  const visits = !request.ongoing && request.visits?.map(bookingDateWithYear).join(" · ");
  const reference = request.channel ? " &nbsp;·&nbsp; Booking " + html(bookingReference(request.id)) : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(summary)}</title></head>
<body style="margin:0;background:#edf1f6;color:#193452;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${html(summary)}</div>
<table ${table} bgcolor="#edf1f6"><tr><td align="center">
<!--[if mso]><table role="presentation" width="540" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table ${table} bgcolor="#ffffff" style="max-width:540px;table-layout:fixed;text-align:left;font-size:15px;line-height:1.4;color:#193452;">
  <tr><td align="center" style="font:bold 19px Georgia,serif;letter-spacing:-.6px;">
    <img src="${siteUrl + defaultMark}" alt="" width="60" height="60" style="vertical-align:middle;margin-right:-8px;">${siteName}
  </td></tr>
  <tr><td><img src="${siteUrl}/email/george-and-milo.jpg" alt="George and Milo relaxing on the deck" width="540" style="display:block;border:0;width:100%;height:auto;"></td></tr>
  <tr><td style="padding:22px 6.5%;overflow-wrap:anywhere;word-break:break-word;">
    <h1 style="margin:0 0 7px;font:normal 32px/1.12 Georgia,serif;letter-spacing:-1px;">${html(title)}</h1>
    <div role="group" aria-label="Your Handoff Windows" style="border-bottom:${rule};padding-bottom:12px;">
      <p style="margin:0 0 10px;padding-bottom:15px;color:#53667d;border-bottom:${rule};">${html(summary)}</p>
      ${visits ? `<p style="margin:0 0 10px;">${html(visits)}</p>` : ""}
      <table ${table}>
        ${handoffRow("Drop-off", details.dropoff, request)}
        ${handoffRow("Pickup", details.pickup, request)}
      </table>
      <p style="margin:5px 0 15px;color:#53667d;font-size:13px;">Omaha time</p>
      ${calendarButton(calendarAction)}
    </div>
    ${updated ? `<p style="margin:16px 0 0;">If you saved the previous times, replace them with the updated times above.</p>` : ""}
    ${email?.note ? `<p style="margin:16px 0 0;"><strong>A Note From Alex and Sarah</strong><br>${html(email.note).replace(/\r?\n/g, "<br>")}</p>` : ""}
    ${paymentSection(request, payment)}
    <p style="margin:20px 0 0;text-align:center;font-size:14px;color:#516177;">Need a change? Reply to this email.</p>
    <p style="margin:12px 0 0;text-align:center;font-size:12px;color:#637084;">Alex &amp; Sarah${reference}</p>
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
