import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CareOptions } from "@/components/care-options";
import { GuestsAndReviews } from "@/components/guests-and-reviews";
import { MeetTheDogs } from "@/components/meet-the-dogs";
import { boardingRate, roverUrl } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function HomePage() {
  return (
    <main id="main" tabIndex={-1}>
      <section className="site-wrap hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <p className="eyebrow">Elkhorn, Nebraska</p>
          <h1 id="home-title">Small-dog boarding and daycare</h1>
          <p className="hero-description">Alex and Sarah care for dogs in their Elkhorn home. There’s a fenced yard for play, room to rest, and someone home during the workday.</p>
          <div className="actions">
            <Link className="button" href="/contact">Check availability</Link>
            <Link className="text-link" href="/pricing">View rates</Link>
          </div>
        </div>
        <figure className="hero-photo">
          <div className="hero-photo-frame">
            <Image
              src="/dogs/george-and-milo.webp"
              alt="George and Milo relaxing on chairs together on the deck"
              fill
              preload
              sizes="(max-width: 760px) 92vw, (max-width: 1250px) 48vw, 610px"
            />
          </div>
          <figcaption>George and Milo on the deck at our home in Elkhorn.</figcaption>
        </figure>
      </section>

      <dl className="site-wrap home-facts">
        <div><dt>Overnight boarding</dt><dd>From ${boardingRate} per night</dd></div>
        <div><dt>First visit</dt><dd>Meet-and-greet available</dd></div>
        <div><dt>On Rover</dt><dd><a href={roverUrl}>Alex &amp; Sarah · Star Sitters</a></dd></div>
      </dl>

      <section className="site-wrap section-split content-section" aria-labelledby="care-title">
        <div>
          <h2 id="care-title">Daycare and boarding</h2>
          <p>Tell us your dates, your dog’s size, and what their usual day looks like.</p>
          <Link className="text-link" href="/services">See what’s included</Link>
        </div>
        <CareOptions />
      </section>

      <section className="host-band" aria-labelledby="meet-title">
        <div className="site-wrap section-split content-section host-layout">
          <MeetTheDogs />
          <div>
            <h2 id="meet-title">Meet Alex and Sarah</h2>
            <p>Alex works from home, so we can plan breaks and meals around your dog’s routine. At a meet-and-greet, you can see where your dog will stay and introduce them to George and Milo.</p>
            <Link className="text-link" href="/about">About our home and dogs</Link>
          </div>
        </div>
      </section>

      <GuestsAndReviews />

      <section className="contact-band" aria-labelledby="contact-title">
        <div className="site-wrap contact-band-inner">
          <h2 id="contact-title">Planning a stay?</h2>
          <Link className="button" href="/contact">Check availability</Link>
        </div>
      </section>
    </main>
  );
}
