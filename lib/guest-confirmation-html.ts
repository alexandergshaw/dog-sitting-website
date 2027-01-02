import { emailColors as colors } from "./booking-email-colors";
import { bookingDateWithYear } from "./availability";
import { bookingReference } from "./booking-channels";
import { bookingDogNames, confirmationHandoff, type BookingDetails } from "./booking-details";
import { escapeHtml as html, type EmailBlock } from "./booking-email-template";
import { paymentSummary, venmoHandle } from "./booking-payment";
import type { BookingRequest } from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { siteName, siteUrl } from "./site";
import { defaultMark } from "./site-brand";

const table = 'role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"';
const rule = `1px solid ${colors.line}`;
// Repeat the type on nested tables because email clients can reset table fonts.
const bodyType = `font-family:Georgia,serif;font-size:16px;line-height:1.4;color:${colors.ink};`;
const displayType = "font-size:24px;font-weight:normal;line-height:1.2;letter-spacing:-.4px;";

function handoffRow(label: string, time: string, request: BookingRequest) {
  const { date, scheduled, window } = confirmationHandoff(time);
  const showDate = !request.visits && request.first !== request.last;
  const previousWindow = request.confirmationEmail?.photoLayout === true
    ? `\n      <br><span>Window &nbsp;${html(window)}</span>` : "";
  return `<tr>
    <td style="padding:6px 8px 6px 0;vertical-align:top;white-space:nowrap;">${label}</td>
    <td align="right" style="padding:6px 0;">
      ${showDate ? html(bookingDateWithYear(date)) + "<br>" : ""}<strong>${html(scheduled)}</strong>${previousWindow}
    </td>
  </tr>`;
}

function calendarButton(action: EmailBlock["action"]) {
  if (!action) return "";
  return `<a href="${html(action.url)}" style="display:block;margin-top:11px;background:${colors.card};padding:10px 8px;border:1px solid ${colors.accent};border-radius:8px;color:${colors.accent};font-weight:bold;line-height:24px;text-align:center;text-decoration:none;">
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
  return `<div role="group" aria-label="${html(label + " · " + amount)}" style="padding-top:14px;">
    <table ${table} style="${bodyType}"><tr>
      <td style="padding-right:8px;"><strong>${label}</strong>${action ? `<br>@${venmoHandle}` : ""}</td>
      <td align="right" style="white-space:nowrap;${amount.length > 9 ? "font-weight:bold;" : displayType}">${amount}</td>
    </tr></table>
    ${notices.map(line => `<p style="margin:8px 0 0;">${html(line)}</p>`).join("")}
    ${action ? `<a href="${html(action.url)}" aria-label="${html(action.label)}" style="display:block;margin-top:14px;padding:13px 10px;background:${colors.accent};border-radius:8px;color:${colors.onAccent};text-decoration:none;text-align:center;font-size:16px;font-weight:bold;line-height:24px;">
      Pay with <img src="${siteUrl}/email/venmo-white.png" alt="Venmo" width="80" height="15" style="border:0;vertical-align:middle;margin:-2px 0 0 4px;color:white;font:bold 16px Georgia,serif;"></a>` : ""}
  </div>`;
}

export function guestConfirmationHtml({ request, details, dates, calendarAction, payment }: {
  request: BookingRequest; details: BookingDetails; dates: string; calendarAction?: EmailBlock["action"]; payment?: EmailBlock;
}) {
  const email = request.confirmationEmail;
  const updated = email?.change === "updated";
  const title = updated ? "Booking Updated for " + bookingDogNames(details) : "See You Soon, " + bookingDogNames(details) + "!";
  const summary = serviceLabel[request.service] + " · " + dates;
  const visits = !request.ongoing && request.visits?.map(bookingDateWithYear).join(" · ");
  const reference = request.channel ? html(bookingReference(request.id)) : "";
  const brand = `<img src="${siteUrl + defaultMark}" alt="" width="56" height="56" style="vertical-align:middle;margin:0 -6px 0 -15px;">${siteName}`;
  // Keep the name live. Clients that drop transforms still place Milo just above the photo.
  const header = email?.photoLayout === "milo" && !email.change && request.status === "approved"
    ? `<table ${table} style="table-layout:fixed;${bodyType}"><tr>
        <td align="left" style="font-weight:bold;letter-spacing:-.3px;vertical-align:middle;">${brand}</td>
        <td align="right" width="31%" valign="bottom"><img src="${siteUrl}/email/milo.png" alt="" width="102" style="display:block;border:0;width:100%;max-width:102px;height:auto;transform:translateY(26%);"></td>
      </tr></table>` : brand;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(summary)}</title></head>
<body style="margin:0;background:${colors.paper};${bodyType}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${html(summary)}</div>
<table ${table} bgcolor="${colors.paper}"><tr><td align="center">
<!--[if mso]><table role="presentation" width="540" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table ${table} bgcolor="${colors.card}" style="max-width:540px;table-layout:fixed;text-align:left;${bodyType}">
  <tr><td align="left" style="padding:1px 6.5%;font-weight:bold;letter-spacing:-.3px;">
    ${header}
  </td></tr>
  <tr><td><img src="${siteUrl}/email/george-and-milo.jpg" alt="George and Milo relaxing on the deck" width="540" style="display:block;border:0;width:100%;height:auto;"></td></tr>
  <tr><td style="padding:21px 6.5% 25px;overflow-wrap:anywhere;word-break:break-word;">
    <h1 style="margin:0 0 8px;text-align:left;${displayType}">${html(title)}</h1>
    <div role="group" aria-label="${email?.photoLayout === true ? "Your Handoff Windows" : "Drop-off and Pickup"}" style="border-bottom:${rule};padding-bottom:14px;">
      <table ${table} style="${bodyType}margin-bottom:8px;border-bottom:${rule};">
        <tr>
          <td align="left" style="vertical-align:top;padding:0 10px 16px 0;overflow-wrap:normal;word-break:normal;">${html(serviceLabel[request.service])}</td>
          <td align="right" style="vertical-align:top;padding-bottom:16px;">${html(dates)}</td>
        </tr>
        ${visits ? `<tr><td colspan="2" align="right" style="padding-bottom:16px;">${html(visits)}</td></tr>` : ""}
      </table>
      <table ${table} style="${bodyType}">
        ${handoffRow("Drop-off", details.dropoff, request)}
        ${handoffRow("Pickup", details.pickup, request)}
      </table>
      ${calendarButton(calendarAction)}
    </div>
    ${updated ? `<p style="margin:16px 0 0;">If you saved the previous times, replace them with the updated times above.</p>` : ""}
    ${email?.note ? `<p style="margin:16px 0 0;"><strong>A Note From Alex and Sarah</strong><br>${html(email.note).replace(/\r?\n/g, "<br>")}</p>` : ""}
    ${paymentSection(request, payment)}
    <p style="margin:18px 0 5px;text-align:left;">Need a change? Reply to this email.</p>
    <table ${table} style="${bodyType}"><tr>
      <td align="left">Alex &amp; Sarah</td>
      ${reference ? `<td align="right" aria-label="Booking ${reference}">${reference}</td>` : ""}
    </tr></table>
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
