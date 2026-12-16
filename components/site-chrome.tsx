/* eslint-disable @next/next/no-html-link-for-pages -- Native fragment links move keyboard focus to the target section. */
import Image from "next/image";
import Link from "next/link";
import { nextdoorUrl, roverUrl, siteName } from "@/lib/site";

function Wordmark() {
  return (
    <Link className="wordmark" href="/" aria-label={`${siteName} home`}>
      <Image className="brand-mark" src="/omaha-dog-den-logo.jpeg" alt="" width={46} height={46} unoptimized />
      {siteName}
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to Content</a>
      <div className="site-wrap header-inner">
        <Wordmark />
        <nav className="site-nav" aria-label="Main navigation">
          <a href="/#services">Services</a>
          <a href="/#rates">Rates</a>
          <a href="/#availability">Availability</a>
          <a href="/#about">About</a>
          <a className="button button-small" href="/#contact">Contact</a>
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
          <a href="/#contact">Contact</a>
          <a href={roverUrl}>Rover <span aria-hidden="true">↗</span></a>
          <a href={nextdoorUrl}>Nextdoor <span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </footer>
  );
}
