import { readAdminDocument } from "./admin-store";
import { roverUrl } from "./site";

export type Rates = { boarding: number | null; daycare: number | null };
export const defaultRates: Rates = { boarding: 2000, daycare: 2000 };
export const ratesPath = "site/rates-v1.json";
export const reviewsPath = "site/reviews-v1.json";

export type CustomerReview = { id: string; author: string; service: string; quote: string; source?: string; hidden?: boolean };
export const maxReviews = 30;
export const defaultReviews: CustomerReview[] = [
  { id: "rover-chris", author: "Chris J.", service: "Boarding",
    quote: "my dog gets so excited when we get there", source: roverUrl },
  { id: "rover-ashley", author: "Ashley P.", service: "Doggy Daycare",
    quote: "They let me set up a meet and greet", source: roverUrl },
  { id: "rover-maria", author: "Maria G.", service: "Boarding",
    quote: "daily photo and video updates", source: roverUrl },
];

export function readRates() {
  return readAdminDocument(ratesPath, defaultRates);
}

export function readCustomerReviews() {
  return readAdminDocument(reviewsPath, defaultReviews);
}

export function publishedReviews(reviews: CustomerReview[]) {
  return reviews.filter(review => !review.hidden);
}

export function updateReviewVisibility(reviews: CustomerReview[], visibleIds: FormDataEntryValue[]) {
  const visible = new Set(visibleIds);
  if (visible.size !== visibleIds.length || visibleIds.some(id => !reviews.some(review => review.id === id))) return null;
  return reviews.map(review => {
    const hidden = !visible.has(review.id);
    return hidden === Boolean(review.hidden) ? review : { ...review, hidden };
  });
}

export function formText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function ratesFromForm(form: FormData): Rates | null {
  function read(service: keyof Rates) {
    const mode = formText(form, service + "Mode");
    if (mode === "quote") return null;
    const value = formText(form, service + "Amount");
    if (mode !== "price" || !/^\d{1,4}(?:\.\d{1,2})?$/.test(value)) return undefined;
    return Math.round(Number(value) * 100);
  }
  const boarding = read("boarding");
  const daycare = read("daycare");
  return boarding === undefined || daycare === undefined ? null : { boarding, daycare };
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function rateText(rates: Rates, service: keyof Rates) {
  const cents = rates[service];
  if (cents === null) return "Ask for a quote";
  const price = currency.format(cents / 100).replace(/\.00$/, "");
  return service === "boarding" ? `From ${price} per night` : `${price} per day`;
}

export function reviewFromForm(form: FormData): Omit<CustomerReview, "id" | "hidden"> | null {
  const author = formText(form, "author");
  const service = formText(form, "service");
  const quote = formText(form, "quote");
  const source = formText(form, "source");
  if (!author || author.length > 80 || service.length > 80 || !quote || quote.length > 600 || source.length > 300) return null;
  if (!source) return { author, service, quote };
  if (!/^https:\/\//i.test(source)) return null;
  try {
    const url = new URL(source);
    if (!url.hostname || url.username || url.password) return null;
    return { author, service, quote, source: url.href };
  } catch {
    return null;
  }
}
