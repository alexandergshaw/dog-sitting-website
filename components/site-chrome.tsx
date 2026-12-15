import Link from "next/link";
import { contactEmail, nextdoorUrl, roverUrl, siteName } from "@/lib/site";

function Wordmark() {
  return (
    <Link className="wordmark" href="/" aria-label={`${siteName} home`}>
      <span className="brand-mark" aria-hidden="true">
        <i /><i /><i /><i /><b />
      </span>
      {siteName}
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="site-wrap header-inner">
        <Wordmark />
        <nav className="site-nav" aria-label="Main navigation">
          <Link href="/services">Services</Link>
          <Link href="/pricing">Rates</Link>
          <Link href="/about">About</Link>
          <Link className="button button-small" href="/contact">Contact</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-wrap footer-inner">
        <div>
          <Wordmark />
          <p>In-home dog care in Elkhorn, Nebraska.</p>
        </div>
        <nav aria-label="Elsewhere">
          <a href={`mailto:${contactEmail}`}>Email</a>
          <a href={roverUrl}>Rover <span aria-hidden="true">↗</span></a>
          <a href={nextdoorUrl}>Nextdoor <span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </footer>
  );
}
