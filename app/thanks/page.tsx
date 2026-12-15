import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Thank you",
  robots: { index: false, follow: true },
};

export default function ThanksPage() {
  return (
    <main id="main" className="site-wrap inner-page">
      <h1>Thanks for stopping by.</h1>
      <p className="intro">Get in touch if you have a question about a stay.</p>
      <Link className="button" href="/contact">Contact Omaha Dog Den <span aria-hidden="true">↗</span></Link>
    </main>
  );
}
