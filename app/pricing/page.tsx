import type { Metadata } from "next";
import Link from "next/link";
import { boardingRate } from "@/lib/site";

export const metadata: Metadata = {
  title: "Rates",
  description: "Check starting prices for overnight boarding and ask about daycare at Omaha Dog Den.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page">
      <div className="section-split">
        <div>
          <h1>Rates</h1>
          <p className="intro">Send us your dates to confirm availability and the total before you book.</p>
          <Link className="button" href="/contact">Ask about rates</Link>
        </div>
        <dl className="rate-list">
          <div><dt>Overnight boarding</dt><dd>From ${boardingRate} per night</dd></div>
          <div><dt>Doggy daycare</dt><dd>Ask for a quote</dd></div>
        </dl>
      </div>
    </main>
  );
}
