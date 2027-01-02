export const fonts = {
  sans: { label: "Geist", css: "var(--font-site-sans), Arial, sans-serif" },
  serif: { label: "Newsreader", css: "var(--font-site-serif), Georgia, serif" },
  arial: { label: "Arial", css: "Arial, sans-serif" },
  georgia: { label: "Georgia", css: "Georgia, serif" },
  system: { label: "System", css: "system-ui, sans-serif" },
} as const;

export const textBlocks = [
  ["wordmark", "Header Site Name", ".site-header .wordmark"],
  ["footer-wordmark", "Footer Site Name", ".site-footer .wordmark"],
  ["menu-services", "Navigation Services", ".site-nav a[href='/#services']"],
  ["menu-rates", "Navigation Rates", ".site-nav a[href='/#rates']"],
  ["menu-availability", "Navigation Availability", ".site-nav a[href='/#availability']"],
  ["menu-about", "Navigation About", ".site-nav a[href='/#about']"],
  ["menu-contact", "Navigation Contact", ".site-nav a[href='/#contact']"],
  ["location", "Opening Location", ".hero .eyebrow"],
  ["headline", "Opening Headline", "#home-title"],
  ["intro", "Opening Description", ".hero-description"],
  ["hero-availability", "Opening Availability Button", ".hero a[href='#availability']"],
  ["hero-rates", "Opening Rates Link", ".hero a[href='#rates']"],
  ["hero-caption", "Opening Photo Caption", ".hero-photo figcaption"],
  ["hero-photos-link", "Opening Photo Gallery Link", ".hero-photo .hero-carousel-link"],
  ["hero-reviews-link", "Opening Reviews Link", ".hero-review .hero-carousel-link"],
  ["services-title", "Services Heading", "#care-title"],
  ["daycare-title", "Daycare Name", ".care-card:nth-child(1) h3"],
  ["daycare-description", "Daycare Description", ".care-card:nth-child(1) p"],
  ["boarding-title", "Boarding Name", ".care-card:nth-child(2) h3"],
  ["boarding-description", "Boarding Description", ".care-card:nth-child(2) p"],
  ["rates-title", "Rates Heading", "#rates-title"],
  ["daycare-rate-label", "Daycare Rate Label", ".care-card:nth-child(1) .care-rate dt"],
  ["daycare-rate", "Daycare Rate", ".care-card:nth-child(1) .care-rate dd"],
  ["boarding-rate-label", "Boarding Rate Label", ".care-card:nth-child(2) .care-rate dt"],
  ["boarding-rate", "Boarding Rate", ".care-card:nth-child(2) .care-rate dd"],
  ["first-visit", "First Visit Link", "#about a[href='#contact']"],
  ["availability-title", "Availability Heading", "#availability-title"],
  ["availability-copy", "Availability Description", "#availability-title + p"],
  ["booking-eligibility", "Booking Weight Limit", ".booking-eligibility"],
  ["calendar-service", "Calendar Service Picker", ".calendar-service"],
  ["calendar-month", "Calendar Month", ".calendar-heading h3"],
  ["calendar-weekday", "Calendar Weekdays", ".calendar-weekday"],
  ["calendar-day", "Calendar Dates", ".calendar-day time"],
  ["calendar-count", "Calendar Slot Counts", ".calendar-day small"],
  ["calendar-note", "Calendar Instructions", ".calendar-note"],
  ["booking-title", "Booking Request Heading", "#booking-request-title"],
  ["booking-selection", "Booking Service and Date", ".booking-request > p"],
  ["booking-labels", "Booking Field Labels", ".booking-request label, .booking-request legend"],
  ["booking-button", "Booking Submit Button", ".booking-request .button"],
  ["booking-status", "Booking Response", ".booking-request [role='status']"],
  ["booking-channel-hints", "Booking Channel Descriptions", ".booking-channel p"],
  ["about-title", "Hosts Heading", "#meet-title"],
  ["about-copy", "Hosts Description", "#meet-title + p"],
  ["about-dogs-title", "Our Dogs Heading", "#dogs-title"],
  ["visit-questions-title", "Before You Book Heading", "#visit-questions-title"],
  ["visit-questions", "Before You Book Questions", ".visit-questions dt"],
  ["visit-answers", "Before You Book Answers", ".visit-questions dd"],
  ["george-name", "George Name", ".dog-grid > figure:nth-child(1) figcaption strong"],
  ["george-caption", "George Caption", ".dog-grid > figure:nth-child(1) figcaption span"],
  ["milo-name", "Milo Name", ".dog-grid > figure:nth-child(2) figcaption strong"],
  ["milo-caption", "Milo Caption", ".dog-grid > figure:nth-child(2) figcaption span"],
  ["guest-title", "Guests Heading", "#guest-title"],
  ["guest-link", "Guest Photos Link", ".guest-gallery > .guest-header a"],
  ["guest-caption", "Guest Photo Captions", ".guest-photos figcaption"],
  ["reviews-title", "Reviews Heading", "#review-title"],
  ["reviews-link", "All Reviews Link", ".reviews-section > .guest-header a"],
  ["contact-title", "Contact Heading", "#contact-title"],
  ["contact-label", "Contact Message Label", ".contact-form label"],
  ["contact-help", "Contact Form Instructions", "#message-help"],
  ["contact-error", "Contact Form Validation", "#message-error"],
  ["contact-button", "Contact Button", ".contact-form .button"],
  ["email-title", "Email Heading", ".contact-checklist h3"],
  ["email-link", "Email Address", ".contact-checklist a"],
  ["contact-availability", "Contact Availability Link", "#contact a[href='#availability']"],
  ["footer-copy", "Footer Description", ".footer-inner p"],
  ["footer-contact", "Footer Contact Link", ".footer-inner a[href='/#contact']"],
  ["footer-rover", "Footer Rover Link", ".footer-inner a[href^='https://www.rover.com']"],
  ["footer-nextdoor", "Footer Nextdoor Link", ".footer-inner a[href^='https://nextdoor.com']"],
] as const;

export type TextStyle = { font?: keyof typeof fonts; size?: number; color?: string };
export type Typography = Record<string, TextStyle>;
export const typographyPath = "site/typography-v1.json";
const selectors = new Map<string, string>(textBlocks.map(([id, , selector]) => [id, selector]));

export function textSelector(block: string) {
  const fixed = selectors.get(block);
  if (fixed) return fixed;
  const review = /^review:([a-z0-9-]{1,50}):(quote|author|service|source)$/.exec(block);
  if (!review) return null;
  const parts = { quote: "blockquote", author: "strong", service: "footer span", source: "footer a" } as const;
  return '[data-review-id="' + review[1] + '"] ' + parts[review[2] as keyof typeof parts];
}

export function textStyleFromForm(form: FormData): TextStyle | null {
  const font = String(form.get("font") ?? "");
  const rawSize = String(form.get("size") ?? "");
  const color = form.get("customColor") === "on" ? String(form.get("color") ?? "") : "";
  const size = rawSize === "" ? undefined : Number(rawSize);
  if (font && !Object.hasOwn(fonts, font) || (size !== undefined && (!/^\d{2,3}$/.test(rawSize) || size < 12 || size > 110)) ||
      (color && !/^#[a-f0-9]{6}$/i.test(color)) || (!color && form.get("customColor") === "on")) return null;
  return { ...(font ? { font: font as keyof typeof fonts } : {}), ...(size ? { size } : {}), ...(color ? { color } : {}) };
}

export function publicTypographyCss(settings: Typography) {
  return Object.entries(settings).flatMap(([block, style]) => {
    const selector = textSelector(block);
    if (!selector || !style) return [];
    const declarations: string[] = [];
    if (style.font && Object.hasOwn(fonts, style.font)) declarations.push("font-family:" + fonts[style.font].css + "!important");
    if (typeof style.size === "number" && Number.isInteger(style.size) && style.size >= 12 && style.size <= 110) {
      const compact = ["calendar-weekday", "calendar-day", "calendar-count"].includes(block);
      const navigation = block.startsWith("menu-");
      declarations.push("font-size:min(" + style.size + "px,max(1rem," +
        (compact ? "4vw),24px" : navigation ? "2.7vw),36px" : block.includes("wordmark") ? "7vw),42px" : "13vw)") + ")!important");
    }
    if (typeof style.color === "string" && /^#[a-f0-9]{6}$/i.test(style.color)) declarations.push("color:" + style.color + "!important");
    return declarations.length ?
      ["body:has(main:not(.admin-layout)) :is(" + selector + "){" + declarations.join(";") + "}"] : [];
  }).join("\n");
}
