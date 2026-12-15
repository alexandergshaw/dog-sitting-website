import type { Metadata } from "next";
import { AvailabilityCalendar } from "@/components/availability-calendar";
import { BookingRequestForm } from "@/components/booking-request-form";
import { CareOptions } from "@/components/care-options";
import { ContactForm } from "@/components/contact-form";
import { GuestsAndReviews } from "@/components/guests-and-reviews";
import { MeetTheDogs } from "@/components/meet-the-dogs";
import { SitePhoto } from "@/components/site-photo";
import { getSiteContent } from "@/lib/site-content";
import { boardingRate, contactEmail, roverUrl } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { today, slots, photos, publishedAt, canRequest } = await getSiteContent();

  return (
    <main id="main" tabIndex={-1}>
      <section className={photos.hero ? "site-wrap hero" : "site-wrap hero hero-without-photo"} aria-labelledby="home-title">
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
      </section>

      <dl className="site-wrap home-facts">
        <div><dt>Overnight Boarding</dt><dd>From ${boardingRate} per night</dd></div>
        <div><dt>First Visit</dt><dd>Meet-and-greet available</dd></div>
        <div><dt>On Rover</dt><dd><a href={roverUrl}>Alex &amp; Sarah · Star Sitters</a></dd></div>
      </dl>

      <section id="services" tabIndex={-1} className="site-wrap section-split content-section" aria-labelledby="care-title">
        <div>
          <h2 id="care-title">Daycare and Boarding</h2>
          <p>Both services take place at our Elkhorn home. Your dog can spend time in our fenced yard and rest indoors between breaks.</p>
          <a className="text-link" href="#contact">Ask About a First Visit</a>
        </div>
        <CareOptions />
      </section>

      <section id="rates" tabIndex={-1} className="rates-band" aria-labelledby="rates-title">
        <div className="site-wrap section-split content-section">
          <div>
            <h2 id="rates-title">Rates</h2>
            <p>Share your dates to confirm availability and the total before booking.</p>
          </div>
          <dl className="rate-list">
            <div><dt>Overnight Boarding</dt><dd>From ${boardingRate} per night</dd></div>
            <div><dt>Doggy Daycare</dt><dd>Ask for a quote</dd></div>
          </dl>
        </div>
      </section>

      <section id="availability" tabIndex={-1} className="site-wrap section-split content-section" aria-labelledby="availability-title">
        <div>
          <h2 id="availability-title">Availability</h2>
          <p>Check openings by date and contact us before making travel plans.</p>
          <a className="text-link" href="#contact">Ask About Your Dates</a>
        </div>
        <div>
          <AvailabilityCalendar today={today} slots={slots} publishedAt={publishedAt} />
          {canRequest && <BookingRequestForm today={today} />}
        </div>
      </section>

      <section id="about" tabIndex={-1} className="host-band" aria-labelledby="meet-title">
        <div className="site-wrap section-split content-section host-layout">
          <div>
            <h2 id="meet-title">Meet Alex and Sarah</h2>
            <p>We’re a husband-and-wife team who care for dogs in our Elkhorn home. Alex works remotely, so we can plan breaks and meals around your dog’s routine. At a meet-and-greet, you can see where your dog will stay and introduce them to George and Milo.</p>
          </div>
          <MeetTheDogs george={photos.george} milo={photos.milo} />
        </div>
      </section>

      <GuestsAndReviews photos={photos.gallery} />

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
    </main>
  );
}
