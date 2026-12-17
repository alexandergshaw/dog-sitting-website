import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { AvailabilityCalendar } from "@/components/availability-calendar";
import { CareOptions } from "@/components/care-options";
import { ContactForm } from "@/components/contact-form";
import { GuestsAndReviews } from "@/components/guests-and-reviews";
import { MeetTheDogs } from "@/components/meet-the-dogs";
import { SitePhoto } from "@/components/site-photo";
import { getSiteContent, publicAppearance } from "@/lib/site-content";
import { contactEmail, roverUrl } from "@/lib/site";
import { rateText } from "@/lib/site-editor";
import type { SectionId } from "@/lib/site-appearance";

export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ today, slots, photos, rates, reviews, publishedAt, canRequest }, appearance] =
    await Promise.all([getSiteContent(), publicAppearance()]);

  const sections: Record<SectionId, ReactNode> = {
    opening: (
      <section className="site-wrap home-opening" aria-labelledby="home-title">
        <div className={photos.hero ? "hero" : "hero hero-without-photo"}>
          <div className="hero-copy">
            <p className="eyebrow">Elkhorn, Nebraska</p>
            <h1 id="home-title">Small-Dog Boarding and Daycare</h1>
            <p className="hero-description">Alex and Sarah care for dogs in their Elkhorn home. There’s a fenced yard for play, room to rest, and someone home during the workday.</p>
            <div className="actions">
              <a className="button" href="#availability">Check Availability</a>
              <a className="text-link" href="#rates">View Rates</a>
            </div>
          </div>
          {photos.hero && <figure className="hero-photo">
            <div className="hero-photo-frame">
              <SitePhoto
                photo={photos.hero}
                fill
                preload
                sizes="(max-width: 760px) 92vw, (max-width: 1250px) 48vw, 610px"
              />
            </div>
            {photos.hero.caption && <figcaption>{photos.hero.caption}</figcaption>}
          </figure>}
        </div>
        <div className="opening-details section-split">
          <section id="services" tabIndex={-1} aria-labelledby="care-title">
            <h2 id="care-title">Daycare and Boarding</h2>
            <CareOptions />
          </section>
          <section id="rates" tabIndex={-1} aria-labelledby="rates-title">
            <h2 id="rates-title">Rates</h2>
            <dl className="rate-list">
              <div><dt>Doggy Daycare</dt><dd>{rateText(rates, "daycare")}</dd></div>
              <div><dt>Overnight Boarding</dt><dd>{rateText(rates, "boarding")}</dd></div>
            </dl>
            <p>Share your dates to confirm availability and the total before booking.</p>
            <div className="actions">
              <a className="text-link" href="#contact">Ask About a First Visit</a>
              <a className="text-link" href={roverUrl}>Alex &amp; Sarah on Rover</a>
            </div>
          </section>
        </div>
      </section>
    ),
    availability: (
      <section id="availability" tabIndex={-1} className="site-wrap section-split content-section" aria-labelledby="availability-title">
        <div>
          <h2 id="availability-title">Availability</h2>
          <p>Choose daycare or overnight boarding and check your whole stay. Once the dates are open, you can send a request for Alex and Sarah to review.</p>
        </div>
        <div>
          <AvailabilityCalendar today={today} slots={slots} publishedAt={publishedAt} canRequest={canRequest}
            rates={{ daycare: rateText(rates, "daycare"), boarding: rateText(rates, "boarding") }} prices={rates} />
        </div>
      </section>
    ),
    about: (
      <section id="about" tabIndex={-1} className="host-band" aria-labelledby="meet-title">
        <div className="site-wrap section-split content-section host-layout">
          <div>
            <h2 id="meet-title">Meet Alex and Sarah</h2>
            <p>We’re a husband-and-wife team who care for dogs in our Elkhorn home. Alex works remotely, so we can plan breaks and meals around your dog’s routine. At a meet-and-greet, you can see where your dog will stay and introduce them to George and Milo.</p>
          </div>
          <MeetTheDogs george={photos.george} milo={photos.milo} />
        </div>
      </section>
    ),
    guests: <GuestsAndReviews photos={photos.gallery} reviews={reviews} />,
    contact: (
      <section id="contact" tabIndex={-1} className="contact-band" aria-labelledby="contact-title">
        <div className="site-wrap contact-layout content-section">
          <div>
            <h2 id="contact-title">Contact Alex and Sarah</h2>
            <p className="intro">Ask about daycare, overnight boarding, or a meet-and-greet.</p>
            <ContactForm />
          </div>
          <aside className="contact-checklist">
            <h3>Email</h3>
            <a className="text-link" href={`mailto:${contactEmail}`}>{contactEmail}</a>
            <p>We’ll reply by email with availability and next steps.</p>
          </aside>
        </div>
      </section>
    ),
  };

  return (
    <main id="main" tabIndex={-1}>
      {appearance.order.map(id => <Fragment key={id}>{sections[id]}</Fragment>)}
    </main>
  );
}
