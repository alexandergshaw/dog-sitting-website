import Image from "next/image";
import { maxReviews, publishedReviews, readCustomerReviews, readRates, type Rates } from "@/lib/site-editor";
import { brandUrl, readBrand, type BrandSlot } from "@/lib/site-brand";
import { readAppearance, readTypography } from "@/lib/site-content";
import { textBlocks } from "@/lib/site-typography";
import { AppearanceFields } from "./appearance-fields";
import { BrandFile } from "./brand-file";
import { TypographyFields } from "./typography-fields";
import { changeBrand, changeReviews, saveAppearance, saveRates, saveReviewVisibility, saveTypography } from "./site-actions";

function RateFields({ service, label, amount }: { service: keyof Rates; label: string; amount: number | null }) {
  return (
    <fieldset className="admin-form">
      <legend>{label}</legend>
      <label>Display
        <select name={service + "Mode"} defaultValue={amount === null ? "quote" : "price"}>
          <option value="price">{service === "boarding" ? "Show starting price" : "Show daily rate"}</option>
          <option value="quote">Ask for a quote</option>
        </select>
      </label>
      <label>{service === "boarding" ? "Price per Dog per Night (USD)" : "Price per Dog per Day (USD)"}
        <input name={service + "Amount"} type="text" inputMode="decimal" maxLength={7}
          defaultValue={amount === null ? "" : (amount / 100).toFixed(2)} />
      </label>
    </fieldset>
  );
}

export async function RatesAdmin() {
  const result = await readRates().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  return (
    <form key={result.revision} action={saveRates} className="admin-form">
      <h2>Service Rates</h2>
      <input type="hidden" name="revision" value={result.revision} />
      <RateFields service="boarding" label="Overnight Boarding" amount={result.data.boarding} />
      <RateFields service="daycare" label="Doggy Daycare" amount={result.data.daycare} />
      <button className="button" type="submit">Save Rates</button>
    </form>
  );
}

export async function ReviewsAdmin() {
  const result = await readCustomerReviews().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { data: reviews, revision } = result;
  return (
    <section className="admin-reviews" aria-labelledby="admin-reviews-title">
      <h2 id="admin-reviews-title">Customer Reviews</h2>
      {publishedReviews(reviews).length === 0 && <p>No reviews are published.</p>}
      {reviews.length < maxReviews && (
        <form action={changeReviews} className="admin-form">
          <input type="hidden" name="revision" value={revision} />
          <label>Reviewer Name<input name="author" maxLength={80} required /></label>
          <label>Service or Attribution (Optional)<input name="service" maxLength={80} /></label>
          <label>Review<textarea name="quote" maxLength={600} rows={4} required /></label>
          <label>Source Link (Optional)<input name="source" type="url" maxLength={300} /></label>
          <label className="admin-inline-check"><input type="checkbox" name="hidden" /> Keep Hidden Until Published</label>
          <button className="button" name="intent" value="add" type="submit">Add Review</button>
        </form>
      )}
      <ul className="admin-review-list" key={revision}>
        {reviews.map((review) => (
          <li key={review.id} className="admin-panel">
            <h3>{review.author}</h3>
            {review.service && <p>{review.service}</p>}
            <p>{review.quote}</p>
            {review.source && <a className="text-link" href={review.source}>Read the Source</a>}
            <p><label><input type="checkbox" name="visibleReview" value={review.id} defaultChecked={!review.hidden}
                form="review-visibility" aria-label={"Show Review by " + review.author} /> Show on Website</label></p>
            <form action={changeReviews}>
              <input type="hidden" name="revision" value={revision} />
              <input type="hidden" name="id" value={review.id} />
              <button className="admin-secondary" name="intent" value="remove" type="submit"
                aria-label={"Remove Review by " + review.author}>Remove Review</button>
            </form>
          </li>
        ))}
      </ul>
      {reviews.length > 0 && <form id="review-visibility" action={saveReviewVisibility}>
        <input type="hidden" name="revision" value={revision} />
        <button className="button" type="submit">Save Review Visibility</button>
      </form>}
    </section>
  );
}

export async function AppearanceAdmin() {
  const result = await readAppearance().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  return (
    <form action={saveAppearance} className="admin-form">
      <h2>Site Appearance</h2>
      <input type="hidden" name="revision" value={result.revision} />
      <AppearanceFields key={result.revision} initial={result.data} />
      <button className="button" type="submit">Save Appearance</button>
    </form>
  );
}

const brandSlots: { slot: BrandSlot; label: string; size: number }[] = [
  { slot: "logo", label: "Site Icon", size: 46 },
  { slot: "favicon", label: "Browser Favicon", size: 24 },
];

export async function BrandAdmin() {
  const result = await readBrand().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  return (
    <section className="admin-reviews" aria-labelledby="admin-brand-title">
      <h2 id="admin-brand-title">Site Icons</h2>
      {brandSlots.map(({ slot, label, size }) => (
        <section key={slot} className="admin-panel admin-brand-panel" aria-labelledby={"brand-" + slot}>
          <h3 id={"brand-" + slot}>{label}</h3>
          <Image src={brandUrl(result.data, slot)} alt={"Current " + label} width={size} height={size} unoptimized />
          <form action={changeBrand} className="admin-form">
            <input type="hidden" name="revision" value={result.revision} />
            <input type="hidden" name="slot" value={slot} />
            <BrandFile key={result.revision} label={label} size={size} />
            <div className="actions">
              <button className="button" name="intent" value="upload" type="submit">Upload {label}</button>
              {result.data[slot] && <button className="admin-secondary" name="intent" value="reset"
                type="submit" formNoValidate>Reset {label}</button>}
            </div>
          </form>
        </section>
      ))}
    </section>
  );
}

export async function TypographyAdmin() {
  const data = await Promise.all([readTypography(), readCustomerReviews(), readAppearance()]).catch(() => null);
  if (!data) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const [typography, reviews, appearance] = data;
  const blocks = [
    ...textBlocks.map(([id, label]) => ({ id: String(id), label: String(label) })),
    ...reviews.data.flatMap(review => ["Quote", "Author", "Service", "Source"].map(part => ({
      id: "review:" + review.id + ":" + part.toLowerCase(),
      label: review.author + " · Review " + part,
    }))),
  ];
  return (
    <form key={typography.revision} action={saveTypography} className="admin-form">
      <h2>Public Text Styles</h2>
      <input type="hidden" name="revision" value={typography.revision} />
      <TypographyFields blocks={blocks} initial={typography.data} background={appearance.data.background} />
      <div className="actions">
        <button className="button" name="intent" value="save" type="submit">Save Text Style</button>
        <button className="admin-secondary" name="intent" value="reset" type="submit" formNoValidate>Reset Text Style</button>
      </div>
    </form>
  );
}
