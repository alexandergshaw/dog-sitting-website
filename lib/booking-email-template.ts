import { emailColors as colors } from "./booking-email-colors";
import { siteName, siteUrl } from "./site";
import { defaultMark } from "./site-brand";

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

type EmailAction = { label: string; url: string; icon?: "google-calendar" | "venmo" };
export type EmailBlock = { heading?: string; lines: string[]; action?: EmailAction; replies?: { accept: string; decline: string; date: string } };

function replyMarkup({ accept, decline, date }: NonNullable<EmailBlock["replies"]>) {
  const button = (label: string, url: string, primary: boolean) =>
    `<a href="${escapeHtml(url)}" aria-label="${label} ${escapeHtml(date)}" style="display:inline-block;margin:6px 8px 0 0;padding:11px 16px;font-size:16px;line-height:22px;font-weight:700;text-decoration:none;border-radius:6px;border:1px solid ${colors.accent};background:${primary ? colors.accent : colors.card};color:${primary ? colors.onAccent : colors.accent};">${label}</a>`;
  return `<div>${button("Accept", accept, true)}${button("Decline", decline, false)}</div>`;
}

function actionMarkup(action: EmailAction, margin = "20px 0") {
  const color = colors.accent;
  const icon = action.icon
    ? `<img src="${siteUrl}/email/${action.icon}.png" width="22" height="22" alt="" style="display:inline-block;vertical-align:middle;background:#fff;padding:3px;border-radius:5px;margin-right:9px;border:0;">`
    : "";
  const padding = action.icon ? "10px 14px" : "12px 18px";
  const labelStyle = action.icon ? "display:inline-block;vertical-align:middle;max-width:calc(100% - 37px);" : "";
  return `<p style="margin:${margin};"><a href="${escapeHtml(action.url)}" style="display:inline-block;max-width:100%;box-sizing:border-box;background:${color};color:${colors.onAccent};border:1px solid ${color};text-decoration:none;font-weight:700;font-size:16px;line-height:1.35;padding:${padding};mso-padding-alt:0;text-underline-color:${color};"><!--[if mso]><i style="mso-font-width:150%;mso-text-raise:18pt" hidden>&emsp;</i><![endif]-->${icon}<span style="${labelStyle}mso-text-raise:9pt;">${escapeHtml(action.label)}</span><!--[if mso]><i style="mso-font-width:150%" hidden>&emsp;&#8203;</i><![endif]--></a></p>`;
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
  const blockMarkup = blocks.map(({ heading, lines, action, replies }) => `
    <div style="margin:18px 0;padding:16px;background:${colors.soft};border:1px solid ${colors.line};">
      ${heading ? `<h2 style="margin:0 0 8px;font-size:17px;line-height:1.4;">${escapeHtml(heading)}</h2>` : ""}
      ${lines.map(line => `<p style="${paragraph}">${format(line)}</p>`).join("")}${action ? actionMarkup(action, "14px 0 0") : ""}${replies ? replyMarkup(replies) : ""}
    </div>`).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${colors.paper};color:${colors.ink};font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${colors.paper};"><tr><td align="center" style="padding:16px 8px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:${colors.card};border:1px solid ${colors.line};text-align:left;color:${colors.ink};">
<tr><td style="padding:20px 22px;border-bottom:1px solid ${colors.line};">
  <img src="${siteUrl + defaultMark}" width="36" height="36" alt="" style="vertical-align:middle;margin-right:8px;">
  <strong style="font-size:16px;">${siteName}</strong>
</td></tr>
<tr><td style="padding:22px;">
  <h1 style="margin:0 0 12px;font:700 28px/1.24 Georgia,serif;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(title)}</h1>
  <p style="${paragraph}">${escapeHtml(preview)}</p>
  ${blockMarkup}
  ${action ? actionMarkup(action) : ""}
  ${note ? `<p style="${paragraph}">${format(note)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 22px;border-top:1px solid ${colors.line};font-size:14px;line-height:1.5;color:${colors.muted};">Alex and Sarah · Omaha Dog Den<br>Elkhorn, Nebraska</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [title, preview, ...blocks.flatMap(({ heading, lines, action, replies }) => ["", ...(heading ? [heading] : []), ...lines,
    ...(action ? ["", action.label, action.url] : []),
    ...(replies ? ["Accept " + replies.date, replies.accept, "Decline " + replies.date, replies.decline] : [])]),
    ...(action ? ["", action.label, action.url] : []), ...(note ? ["", note] : []),
    "", "Alex and Sarah · Omaha Dog Den", "Elkhorn, Nebraska"].join("\n");
  return { html, text };
}
