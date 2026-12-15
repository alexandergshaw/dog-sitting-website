import type { Metadata } from "next";
import Link from "next/link";
import { CareOptions } from "@/components/care-options";

export const metadata: Metadata = {
  title: "Boarding & Daycare",
  description: "Explore small-dog daycare and overnight boarding at Omaha Dog Den in Elkhorn.",
  alternates: { canonical: "/services" },
};

export default function ServicesPage() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page">
      <div className="section-split">
        <div>
          <h1>Boarding and daycare</h1>
          <p className="intro">Both services take place at our home in Elkhorn. Your dog can spend time in the fenced yard and rest indoors between breaks.</p>
          <Link className="button" href="/contact">Check availability</Link>
        </div>
        <CareOptions />
      </div>
      <section className="detail-section" aria-labelledby="first-visit">
        <h2 id="first-visit">Before the first visit</h2>
        <p>Email us with your dates and your dog’s age, weight, and usual routine. We’ll confirm whether we can accommodate them and arrange a meet-and-greet if you’d like one.</p>
        <Link className="text-link" href="/pricing">View rates</Link>
      </section>
    </main>
  );
}
