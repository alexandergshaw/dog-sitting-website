import type { Metadata } from "next";
import Link from "next/link";
import { MeetTheDogs } from "@/components/meet-the-dogs";

export const metadata: Metadata = {
  title: "Meet Alex and Sarah",
  description: "Meet Alex, Sarah, George, and Milo at Omaha Dog Den in Elkhorn, Nebraska.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page">
      <section className="section-split about-layout">
        <div>
          <h1>Meet Alex and Sarah</h1>
          <p className="intro">We’re a husband-and-wife team who board dogs in our Elkhorn home. Alex works remotely, so we have time during the day for yard breaks, meals, and company.</p>
          <p>George is our Basset Hound and Milo is our Maltese. At a meet-and-greet, your dog can explore and take their time meeting ours.</p>
          <div className="page-actions"><Link className="button" href="/contact">Ask about a meet-and-greet</Link></div>
        </div>
        <MeetTheDogs />
      </section>
    </main>
  );
}
