import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { circleFavicon } from "./favicon-image";
import { appearanceFromForm, appearanceWithServices, defaultAppearance, foregroundForBackground } from "./site-appearance";
import { brandSlot, brandUrl, defaultMark } from "./site-brand";
import { defaultRates, defaultReviews, publishedReviews, rateText, ratesFromForm, reviewFromForm, updateReviewVisibility } from "./site-editor";
import { publicTypographyCss, textStyleFromForm } from "./site-typography";
import { publicQuote, publicQuoteStyles } from "./public-quotes";

function fields(values: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

describe("owner homepage controls", () => {
  it("keeps attribution in admin and sends only the quote and a stable key to visitors", () => {
    const review = { ...defaultReviews[0], id: "rover-aubrey", author: "Aubrey H." };
    const visible = publicQuote(review);
    expect(visible).toEqual({ id: expect.stringMatching(/^[a-f0-9]{24}$/), quote: review.quote });
    expect(publicQuote({ ...review, quote: "Edited" }).id).toBe(visible.id);
    expect(publicQuote(defaultReviews[1]).id).not.toBe(visible.id);
    expect(review.author).toBe("Aubrey H.");
    const styles = publicQuoteStyles({
      headline: { size: 42 }, "review:rover-aubrey:quote": { size: 21 },
      "review:rover-aubrey:author": { size: 18 }, "review:rover-aubrey:source": { size: 16 },
    });
    expect(styles).toEqual({ headline: { size: 42 }, [`review:${visible.id}:quote`]: { size: 21 } });
    expect(publicTypographyCss(styles)).toContain(`[data-review-id="${visible.id}"] blockquote`);
  });

  it("shows daily and nightly rates and preserves quote mode and exact cents", () => {
    expect(rateText(defaultRates, "boarding")).toBe("$20 per night");
    expect(rateText({ ...defaultRates, boarding: 3025 }, "boarding")).toBe("$30.25 per night");
    expect(rateText({ ...defaultRates, boarding: null }, "boarding")).toBe("Ask for a quote");
    expect(rateText(defaultRates, "daycare")).toBe("$20 per day");
    expect(rateText({ ...defaultRates, daycare: null }, "daycare")).toBe("Ask for a quote");
    const rates = ratesFromForm(fields({
      boardingMode: "quote", boardingAmount: "unused", daycareMode: "price", daycareAmount: "27.95",
    }));
    expect(rates).toEqual({ boarding: null, daycare: 2795 });
    expect(rateText(rates!, "daycare")).toBe("$27.95 per day");
  });

  it.each(["", "-2", "1e2", "10000", "23.123", "$3", "20,00"])("rejects malformed price %j", boardingAmount => {
    expect(ratesFromForm(fields({ boardingMode: "price", boardingAmount, daycareMode: "quote" }))).toBeNull();
  });

  it("retains review attribution, treats text as text, and rejects unsafe links", () => {
    expect(defaultReviews.every(item => item.source?.startsWith("https://www.rover.com/"))).toBe(true);
    expect(new Set(defaultReviews.map(item => item.id)).size).toBe(defaultReviews.length);
    const content = { author: "  Élodie R.  ", quote: "My dog <3 the yard." };
    expect(reviewFromForm(fields(content))).toEqual({ author: "Élodie R.", service: "", quote: content.quote });
    expect(reviewFromForm(fields({ ...content, source: "https://example.com/reviews/249" }))?.source)
      .toBe("https://example.com/reviews/249");
    for (const source of ["javascript:alert(1)", "//example.com", "https://a:b@example.com/", "http://example.com"]) {
      expect(reviewFromForm(fields({ ...content, source }))).toBeNull();
    }
  });

  it("keeps existing reviews published by default and saves a reversible selection in stored order", () => {
    const [first, second, third] = defaultReviews;
    const saved = [first, { ...second, hidden: true }, third];
    expect(publishedReviews(saved)).toEqual([first, third]);
    const updated = updateReviewVisibility(saved, [third.id, second.id])!;
    expect(publishedReviews(updated).map(review => review.id)).toEqual([second.id, third.id]);
    expect(updated[0]).toEqual({ ...first, hidden: true });
    expect(updated[2]).toBe(third);
    expect(publishedReviews(updateReviewVisibility(updated, [])!)).toEqual([]);
    expect(updateReviewVisibility(saved, [first.id, first.id])).toBeNull();
    expect(updateReviewVisibility(saved, ["missing"])).toBeNull();
  });

  it("requires the exact homepage section set and saves each color and radius independently", () => {
    const order = ["opening", "about", "services", "availability", "contact", "guests"];
    expect(appearanceFromForm(fields({
      order: order.join(","), customBackground: "on", background: "#192538",
      customButtons: "on", buttonRadius: "0", photoRadius: "30",
    }))).toEqual({ order, background: "#192538", buttonRadius: 0, photoRadius: null });
    expect(appearanceFromForm(fields({ order: defaultAppearance.order.join(",") }))).toEqual(defaultAppearance);
    const invalidValues: Record<string, string>[] = [
      { order: order.slice(1).join(",") }, { order: [...order.slice(1), "about"].join(",") },
      { customPhotos: "on", photoRadius: "49" }, { customBackground: "on", background: "red;" },
    ];
    for (const override of invalidValues) {
      expect(appearanceFromForm(fields({ order: order.join(","), ...override }))).toBeNull();
    }
    expect(foregroundForBackground("#192538")).toBe("#fff");
    expect(foregroundForBackground("#f8f6f1")).toBe("#000");
    expect(foregroundForBackground("#767676")).toBe("#000");
  });

  it("adds Services to legacy appearance orders without losing existing positions or styling", () => {
    expect(appearanceWithServices({ ...defaultAppearance,
      order: ["opening", "availability", "about", "guests", "contact"],
    })).toEqual(defaultAppearance);

    const migrated = appearanceWithServices({ ...defaultAppearance,
      order: ["contact", "opening", "about", "availability", "guests"],
      background: "#192538", buttonRadius: 7, photoRadius: 12,
    });
    expect(migrated).toEqual({ order: ["contact", "opening", "services", "about", "availability", "guests"],
      background: "#192538", buttonRadius: 7, photoRadius: 12 });
    expect(appearanceWithServices(migrated)).toBe(migrated);
  });

  it("serves distinct brand URLs and retains an alpha channel in the default mark", async () => {
    const logo = "3c7d3f34-b826-4ea3-b7d3-6256ba76158e";
    expect(brandSlot("logo")).toBe(true);
    expect(brandSlot("../logo")).toBe(false);
    expect(brandUrl({ logo, favicon: null }, "logo")).toBe("/api/site-brand/logo/" + logo);
    expect(brandUrl({ logo, favicon: null }, "favicon")).toBe("/favicon-circle?v=2");
    expect(brandUrl({ logo: null, favicon: logo }, "favicon")).toBe("/api/site-brand/favicon/" + logo + "?backing=circle&v=2");
    const { data, info } = await sharp("public" + defaultMark).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);
    expect(data.some((value, index) => index % 4 === 3 && value > 200)).toBe(true);
    const favicon = await circleFavicon(await sharp("public" + defaultMark).png().toBuffer());
    const pixels = await sharp(Buffer.from(favicon)).ensureAlpha().raw().toBuffer();
    expect([...pixels.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
    const circle = (5 * 128 + 64) * 4;
    expect([...pixels.subarray(circle, circle + 4)]).toEqual([255, 255, 255, 255]);
  });

  it("applies only known selectors and safe font, size, and color settings to public text blocks", () => {
    const style = textStyleFromForm(fields({ font: "georgia", size: "42", customColor: "on", color: "#123456" }));
    expect(style).toEqual({ font: "georgia", size: 42, color: "#123456" });
    expect(publicTypographyCss({ headline: style!, "review:rover-dina:quote": { size: 22 }, bogus: { size: 110 } }))
      .toContain(' :is([data-review-id="rover-dina"] blockquote){font-size:min(22px,max(1rem,13vw))!important}');
    expect(publicTypographyCss({ headline: style!, bogus: { size: 110 } }))
      .toBe("body:has(main:not(.admin-layout)) :is(#home-title){font-family:Georgia, serif!important;font-size:min(42px,max(1rem,13vw))!important;color:#123456!important}");
    expect(textStyleFromForm(fields({ font: "</style>", size: "42" }))).toBeNull();
    expect(textStyleFromForm(fields({ customColor: "on", color: "#000}body{" }))).toBeNull();
  });
});
