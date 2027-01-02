import Link from "next/link";
import { DenIllustration } from "@/components/den-illustration";

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page missing-page">
      <DenIllustration scene="trail" />
      <p className="eyebrow">404</p>
      <h1>Page Not Found</h1>
      <p>Check the address or head back to Omaha Dog Den.</p>
      <Link className="button" href="/">Back to Home</Link>
    </main>
  );
}
