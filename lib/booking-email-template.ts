import { siteName, siteUrl } from "./site";
import { defaultMark } from "./site-brand";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

type EmailAction = { label: string; url: string; logo?: "google-calendar" | "venmo" };
export type EmailBlock = { heading?: string; lines: string[]; action?: EmailAction };

function logoButton({ label, url, logo }: EmailAction) {
  const venmo = logo === "venmo";
  const colors = venmo ? "background:#15538a;border:1px solid #15538a;color:#ffffff;" :
    "background:#ffffff;border:1px solid #a7b9c8;color:#173959;";
  const content = venmo
    ? `Pay with <img src="${siteUrl}/email/venmo-white.png" width="85" height="16" alt="Venmo" style="vertical-align:middle;margin-left:4px;border:0;color:#ffffff;font:700 15px Arial,sans-serif;">`
    : `<img src="${siteUrl}/email/google-calendar.png" width="24" height="24" alt="" style="vertical-align:middle;margin-right:8px;border:0;"><span style="vertical-align:middle;">${escapeHtml(label)}</span>`;
  return `<p style="margin:14px 0 0;max-width:312px;"><a href="${escapeHtml(url)}" aria-label="${escapeHtml(label)}" style="display:block;${colors}border-radius:6px;text-align:center;text-decoration:none;font-weight:700;font-size:16px;line-height:24px;padding:11px 12px;mso-padding-alt:11px 12px;">${content}</a></p>`;
}

function actionMarkup(action: EmailAction, color = "#234e3d", margin = "20px 0") {
  if (action.logo) return logoButton(action);
  return `<p style="margin:${margin};"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:${color};color:#fffefa;border:1px solid ${color};text-decoration:none;font-weight:700;font-size:16px;line-height:1.35;padding:12px 18px;mso-padding-alt:0;text-underline-color:${color};"><!--[if mso]><i style="mso-font-width:150%;mso-text-raise:18pt" hidden>&emsp;</i><![endif]--><span style="mso-text-raise:9pt;">${escapeHtml(action.label)}</span><!--[if mso]><i style="mso-font-width:150%" hidden>&emsp;&#8203;</i><![endif]--></a></p>`;
}

export function bookingEmail({ title, preview, blocks, action, note }: {
  title: string;
  preview: string;
  blocks: EmailBlock[];
  action?: EmailAction;
  note?: string;
}) {
  const paragraph = "margin:0 0 8px;font-size:16px;line-height:1.55;overflow-wrap:anywhere;";
  const format = (line: string) => escapeHtml(line).replace(/\r?\n/g, "<br>");
  const blockMarkup = blocks.map(({ heading, lines, action }) => `
    <div style="margin:18px 0;padding:16px;background:#e7eee5;border:1px solid #d6dbd0;">
      ${heading ? `<h2 style="margin:0 0 8px;font-size:17px;line-height:1.4;">${escapeHtml(heading)}</h2>` : ""}
      ${lines.map(line => `<p style="${paragraph}">${format(line)}</p>`).join("")}${action ? actionMarkup(action, "#15538a", "14px 0 0") : ""}
    </div>`).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f7f4ec;color:#242d27;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f4ec;"><tr><td align="center" style="padding:16px 8px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffefa;border:1px solid #d6dbd0;text-align:left;color:#242d27;">
<tr><td style="padding:20px 22px;border-bottom:1px solid #d6dbd0;">
  <img src="${siteUrl + defaultMark}" width="36" height="36" alt="" style="vertical-align:middle;margin-right:8px;">
  <strong style="font-size:16px;">${siteName}</strong>
</td></tr>
<tr><td style="padding:22px;">
  <h1 style="margin:0 0 12px;font:700 28px/1.24 Georgia,serif;">${escapeHtml(title)}</h1>
  <p style="${paragraph}">${escapeHtml(preview)}</p>
  ${blockMarkup}
  ${action ? actionMarkup(action) : ""}
  ${note ? `<p style="${paragraph}">${format(note)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 22px;border-top:1px solid #d6dbd0;font-size:14px;line-height:1.5;color:#4d5b52;">Alex and Sarah · Omaha Dog Den<br>Elkhorn, Nebraska</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [title, preview, ...blocks.flatMap(({ heading, lines, action }) => ["", ...(heading ? [heading] : []), ...lines,
    ...(action ? ["", action.label, action.url] : [])]),
    ...(action ? ["", action.label, action.url] : []), ...(note ? ["", note] : []),
    "", "Alex and Sarah · Omaha Dog Den", "Elkhorn, Nebraska"].join("\n");
  return { html, text };
}
