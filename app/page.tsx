import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { AvailabilityCalendar } from "@/components/availability-calendar";
import { CareOptions } from "@/components/care-options";
import { ContactForm } from "@/components/contact-form";
import { DenIllustration } from "@/components/den-illustration";
import { GuestsAndReviews } from "@/components/guests-and-reviews";
import { HeroPhotos, HeroReviews } from "@/components/hero-carousels";
import { MeetTheDogs } from "@/components/meet-the-dogs";
import { getSiteContent, publicAppearance } from "@/lib/site-content";
import { contactEmail, contactPhone, dogSizePolicy, roverUrl } from "@/lib/site";
import { rateText } from "@/lib/site-editor";
import { publicQuote } from "@/lib/public-quotes";
import type { SectionId } from "@/lib/site-appearance";

export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ today, photos, rates, reviews, hours }, appearance] =
    await Promise.all([getSiteContent(), publicAppearance()]);
  const featured = reviews.findIndex(review => review.source === roverUrl && review.quote.length <= 140);
  const quotes = reviews.map(publicQuote);
  const heroReviews = featured > 0 ? [quotes[featured], ...quotes.filter((_, index) => index !== featured)] : quotes;
  const heroPhotos = photos.hero ? [...new Map([photos.hero, ...photos.gallery].map(photo => [photo.id, photo])).values()] : [];
  const rateLabels = { daycare: rateText(rates, "daycare"), boarding: rateText(rates, "boarding") };

  const sections: Record<SectionId, ReactNode> = {
    opening: (
      <section className="site-wrap home-opening" aria-labelledby="home-title">
        <div className={photos.hero ? "hero" : "hero hero-without-photo"}>
          <div className="hero-copy">
            <p className="eyebrow">Elkhorn, Nebraska</p>
            <h1 id="home-title">Small-Dog Boarding and Daycare</h1>
            <p className="hero-description">
              <span className="desktop-copy">Alex and Sarah offer in-home care with a fenced yard and space to rest.</span>
              <span className="mobile-copy">In-home care with a fenced yard.</span>
            </p>
            <div className="actions">
              <a className="button" href="#availability">Request Care</a>
              <a className="text-link" href="#rates">View Rates</a>
            </div>
          </div>
          <HeroPhotos photos={heroPhotos} hasGallery={photos.gallery.length > 0} />
          <HeroReviews reviews={heroReviews} />
        </div>
      </section>
    ),
    availability: (
      <section id="availability" tabIndex={-1} className="availability-band" aria-labelledby="availability-title">
        <div id="availability-daycare" className="booking-service-target" />
        <div id="availability-boarding" className="booking-service-target" />
        <div className="site-wrap content-section public-columns booking-layout">
          <div className="booking-intro">
            <h2 id="availability-title">Request Care</h2>
            <p className="desktop-copy">Choose your preferred dates. We’ll check our schedule and email you to confirm.</p>
            <p className="booking-eligibility">
              <span className="desktop-copy">{dogSizePolicy}</span><span className="mobile-copy">For dogs up to 20 lb each.</span>
            </p>
          </div>
          <div>
            <AvailabilityCalendar today={today}
              hours={hours} rates={rateLabels} prices={rates} />
          </div>
        </div>
      </section>
    ),
    services: (
      <section id="services" tabIndex={-1} className="site-wrap content-section public-columns services-section" aria-labelledby="care-title">
        <h2 id="care-title">Services and <span id="rates-title">Rates</span></h2>
        <section id="rates" tabIndex={-1} aria-labelledby="rates-title">
          <CareOptions rates={rateLabels} />
        </section>
      </section>
    ),
    about: (
      <section id="about" tabIndex={-1} className="host-band" aria-label="About Omaha Dog Den">
        <div className="site-wrap public-columns content-section host-layout">
          <div>
            <h2 id="meet-title">Your Sitters</h2>
            <p>
              We’re <strong>Alex and Sarah</strong>. We care for your dog in our Elkhorn home.
              <span className="desktop-copy"> Alex works from home, so we can keep meals and breaks on your dog’s usual schedule.</span>
            </p>
            <a className="text-link" href="#contact">Ask About a Meet-and-Greet</a>
          </div>
          <section className="resident-dogs" aria-labelledby="dogs-title">
            <h2 id="dogs-title">Our Dogs</h2>
            <MeetTheDogs george={photos.george} milo={photos.milo} />
          </section>
        </div>
        <section className="site-wrap visit-questions" aria-labelledby="visit-questions-title">
          <div className="questions-heading">
            <h3 id="visit-questions-title">Before You Book</h3>
            <DenIllustration scene="listening" />
          </div>
          <dl>
            <div><dt>What Size Dogs Do You Accept?</dt><dd>{dogSizePolicy}</dd></div>
            <div><dt>Can I Meet You First?</dt><dd>Send us a message to arrange a visit at our home.</dd></div>
            <div><dt>When Do I Pay?</dt><dd>After approval, we’ll email the final price and arrange payment.</dd></div>
          </dl>
        </section>
      </section>
    ),
    guests: <GuestsAndReviews photos={photos.gallery} reviews={quotes} />,
    contact: (
      <section id="contact" tabIndex={-1} className="contact-band" aria-labelledby="contact-title">
        <div className="site-wrap public-columns contact-layout content-section">
          <div>
            <h2 id="contact-title">Contact Alex and Sarah</h2>
            <div className="contact-methods">
              <div>
                <aside className="contact-checklist">
                  <h3>Email</h3>
                  <a className="text-link" href={`mailto:${contactEmail}`}>{contactEmail}</a>
                </aside>
                <a className="text-link contact-text-link" href={contactPhone.sms}>
                  Text Us <span>{contactPhone.display}</span>
                </a>
                <a className="text-link" href="#availability">Request Care</a>
              </div>
              <DenIllustration scene="contact" />
            </div>
          </div>
          <ContactForm />
        </div>
      </section>
    ),
  };

  return (
    <main id="main" tabIndex={-1}>
      <noscript><style>{".hero-carousel-controls{display:none}"}</style></noscript>
      {appearance.order.map(id => <Fragment key={id}>{sections[id]}</Fragment>)}
    </main>
  );
}
