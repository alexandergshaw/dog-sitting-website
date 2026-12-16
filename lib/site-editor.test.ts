import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { appearanceFromForm, defaultAppearance, foregroundForBackground } from "./site-appearance";
import { brandSlot, brandUrl, defaultMark } from "./site-brand";
import { defaultRates, defaultReviews, rateText, ratesFromForm, reviewFromForm } from "./site-editor";

function fields(values: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

describe("owner homepage controls", () => {
  it("keeps default boarding and quotes, and preserves exact cents and separate billing units", () => {
    expect(rateText(defaultRates, "boarding")).toBe("From $20 per night");
    expect(rateText(defaultRates, "daycare")).toBe("Ask for a quote");
    const rates = ratesFromForm(fields({
      boardingMode: "quote", boardingAmount: "unused", daycareMode: "price", daycareAmount: "27.95",
    }));
    expect(rates).toEqual({ boarding: null, daycare: 2795 });
    expect(rateText(rates!, "daycare")).toBe("From $27.95 per day");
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

  it("requires the exact homepage section set and saves each color and radius independently", () => {
    const order = ["opening", "about", "availability", "contact", "guests"];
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

  it("serves distinct brand URLs and retains an alpha channel in the default mark", async () => {
    const logo = "3c7d3f34-b826-4ea3-b7d3-6256ba76158e";
    expect(brandSlot("logo")).toBe(true);
    expect(brandSlot("../logo")).toBe(false);
    expect(brandUrl({ logo, favicon: null }, "logo")).toBe("/api/site-brand/logo/" + logo);
    expect(brandUrl({ logo, favicon: null }, "favicon")).toBe(defaultMark);
    const { data, info } = await sharp("public" + defaultMark).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);
    expect(data.some((value, index) => index % 4 === 3 && value > 200)).toBe(true);
  });
});
