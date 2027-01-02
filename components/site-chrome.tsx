/* eslint-disable @next/next/no-html-link-for-pages -- Native fragment links move keyboard focus to the target section. */
import Image from "next/image";
import Link from "next/link";
import { HeaderScrollOffset } from "@/components/header-scroll-offset";
import { FooterIllustration } from "@/components/den-illustration";
import { nextdoorUrl, roverUrl, siteName } from "@/lib/site";
import type { SectionId } from "@/lib/site-appearance";

function Wordmark({ logo }: { logo: string }) {
  return (
    <Link className="wordmark" href="/" aria-label={`${siteName} home`}>
      <Image className="brand-mark" src={logo} alt="" width={46} height={46} unoptimized />
      {siteName}
    </Link>
  );
}

const navigation: Record<SectionId, { id: string; label: string }[]> = {
  opening: [],
  availability: [{ id: "availability", label: "Request Care" }],
  services: [{ id: "services", label: "Services" }, { id: "rates", label: "Rates" }],
  about: [{ id: "about", label: "About" }],
  guests: [],
  contact: [{ id: "contact", label: "Contact" }],
};

export function SiteHeader({ order, logo }: { order: SectionId[]; logo: string }) {
  return (
    <header className="site-header" id="site-header">
      <HeaderScrollOffset />
      <a className="skip-link" href="#main">Skip to Content</a>
      <div className="site-wrap header-inner">
        <Wordmark logo={logo} />
        <nav className="site-nav" aria-label="Main navigation">
          {order.flatMap(id => navigation[id]).map(({ id, label }) => (
            id === "availability" ? (
              <a key={id} className="button nav-booking" href="/#availability" aria-label={label}>
                <span className="nav-booking-wide">{label}</span><span className="nav-booking-compact">Request Care</span>
              </a>
            ) : <a key={id} href={"/#" + id}>{label}</a>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ logo }: { logo: string }) {
  return (
    <footer className="site-footer">
      <div className="site-wrap footer-inner">
        <div>
          <Wordmark logo={logo} />
          <p>In-home dog care in Elkhorn, Nebraska.</p>
        </div>
        <FooterIllustration />
        <nav aria-label="Elsewhere">
          <a href="/#contact">Contact</a>
          <a href={roverUrl}>Rover <span aria-hidden="true">↗</span></a>
          <a href={nextdoorUrl}>Nextdoor <span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </footer>
  );
}
