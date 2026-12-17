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
  const featuredReview = reviews.find(review => review.source === roverUrl && review.quote.length <= 140);
  const rateLabels = { daycare: rateText(rates, "daycare"), boarding: rateText(rates, "boarding") };

  const sections: Record<SectionId, ReactNode> = {
    opening: (
      <section className="site-wrap home-opening" aria-labelledby="home-title">
        <div className={photos.hero ? "hero" : "hero hero-without-photo"}>
          <div className="hero-copy">
            <p className="eyebrow">Elkhorn, Nebraska</p>
            <h1 id="home-title">Small-Dog Boarding and Daycare</h1>
            <p className="hero-description">In-home care with Alex and Sarah, with a fenced yard for play and space to settle in.</p>
            <div className="actions">
              <a className="button" href="#availability">Check Availability</a>
              <a className="text-link" href="#rates">View Rates</a>
            </div>
            {featuredReview && <article className="hero-review" aria-label="Featured Rover Review" data-review-id={featuredReview.id}>
              <blockquote>“{featuredReview.quote}”</blockquote>
              <footer><strong>{featuredReview.author}</strong> <span>on Rover</span><a href="#reviews">Read Reviews</a></footer>
            </article>}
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
        <section id="services" tabIndex={-1} className="opening-details" aria-labelledby="care-title">
          <h2 id="care-title">Services and <span id="rates-title">Rates</span></h2>
          <section id="rates" tabIndex={-1} aria-labelledby="rates-title">
            <CareOptions rates={rateLabels} />
            <p>Alex and Sarah confirm the final price by email.</p>
          </section>
        </section>
      </section>
    ),
    availability: (
      <section id="availability" tabIndex={-1} className="site-wrap content-section booking-layout" aria-labelledby="availability-title">
        <div>
          <h2 id="availability-title">Check Availability</h2>
          <p>Choose your service and dates. If your whole stay is available, tell us about your dog and send a request. Alex and Sarah will email you after reviewing it.</p>
        </div>
        <div>
          <AvailabilityCalendar today={today} slots={slots} publishedAt={publishedAt} canRequest={canRequest}
            rates={rateLabels} prices={rates} />
        </div>
      </section>
    ),
    about: (
      <section id="about" tabIndex={-1} className="host-band" aria-labelledby="meet-title">
        <div className="site-wrap section-split content-section host-layout">
          <div>
            <h2 id="meet-title">Meet Alex and Sarah</h2>
            <p>We’re a husband-and-wife team who care for dogs in our Elkhorn home. Alex works remotely, so we can plan breaks and meals around your dog’s routine. At a meet-and-greet, you can see where your dog will stay and introduce them to George and Milo.</p>
            <a className="text-link" href="#contact">Ask About a Meet-and-Greet</a>
          </div>
          <MeetTheDogs george={photos.george} milo={photos.milo} />
        </div>
        <section className="site-wrap visit-questions" aria-labelledby="visit-questions-title">
          <h3 id="visit-questions-title">Before You Book</h3>
          <dl>
            <div><dt>Can I Meet You First?</dt><dd>Yes. Send us a message to arrange a meet-and-greet at our home.</dd></div>
            <div><dt>Can I Request Weekly Daycare?</dt><dd>Yes. Choose Repeat Weekly and pick the weekdays you’d like us to check.</dd></div>
            <div><dt>When Do I Pay?</dt><dd>After we approve your request, we’ll email you the final price and arrange payment directly.</dd></div>
          </dl>
        </section>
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
          <div>
            <aside className="contact-checklist">
              <h3>Email</h3>
              <a className="text-link" href={`mailto:${contactEmail}`}>{contactEmail}</a>
              <p>We’ll reply by email with availability and next steps.</p>
            </aside>
            <a className="text-link" href="#availability">Check Availability</a>
          </div>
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
