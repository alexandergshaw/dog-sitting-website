import { createHash } from "node:crypto";
import type { CustomerReview } from "./site-editor";
import type { Typography } from "./site-typography";

// Old storage keys can contain a reviewer's name. Use the same neutral key for
// public fragment links, carousel slides and the owner's custom quote styles.
function quoteId(id: string) {
  return createHash("sha256").update(id).digest("hex").slice(0, 24);
}

export type PublicQuote = Pick<CustomerReview, "id" | "quote">;

export function publicQuote({ id, quote }: CustomerReview): PublicQuote {
  return { id: quoteId(id), quote };
}

export function publicQuoteStyles(settings: Typography) {
  const styles: Typography = {};
  for (const [block, style] of Object.entries(settings)) {
    if (!block.startsWith("review:")) {
      styles[block] = style;
      continue;
    }
    const match = /^review:([a-z0-9-]{1,50}):quote$/.exec(block);
    if (match) styles[`review:${quoteId(match[1])}:quote`] = style;
  }
  return styles;
}
