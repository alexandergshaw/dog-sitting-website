import type { Metadata } from "next";
import Image from "next/image";
import { AvailabilityCalendar } from "@/components/availability-calendar";
import { CareOptions } from "@/components/care-options";
import { ContactForm } from "@/components/contact-form";
import { GuestsAndReviews } from "@/components/guests-and-reviews";
import { MeetTheDogs } from "@/components/meet-the-dogs";
import { getAvailability } from "@/lib/availability";
import { boardingRate, contactEmail, roverUrl } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };
export const dynamic = "force-dynamic";

const centralDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export default async function HomePage() {
  const dateParts = Object.fromEntries(centralDate.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const today = [dateParts.year, dateParts.month, dateParts.day].join("-");
  const availability = await getAvailability(today);

  return (
    <main id="main" tabIndex={-1}>
      <section className="site-wrap hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <p className="eyebrow">Elkhorn, Nebraska</p>
          <h1 id="home-title">Small-Dog Boarding and Daycare</h1>
          <p className="hero-description">Alex and Sarah care for dogs in their Elkhorn home. There’s a fenced yard for play, room to rest, and someone home during the workday.</p>
          <div className="actions">
            <a className="button" href="#availability">Check Availability</a>
            <a className="text-link" href="#rates">View Rates</a>
          </div>
        </div>
        <figure className="hero-photo">
          <div className="hero-photo-frame">
            <Image
            src="/dogs/george-on-deck.webp"
            alt="George, our Basset Hound, resting in a wicker chair on the deck"
              fill
              preload
              sizes="(max-width: 760px) 92vw, (max-width: 1250px) 48vw, 610px"
            />
          </div>
          <figcaption>George on the deck at our home in Elkhorn.</figcaption>
        </figure>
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
        <AvailabilityCalendar key={availability.validUntil} today={today} {...availability} />
      </section>

      <section id="about" tabIndex={-1} className="host-band" aria-labelledby="meet-title">
        <div className="site-wrap section-split content-section host-layout">
          <div>
            <h2 id="meet-title">Meet Alex and Sarah</h2>
            <p>We’re a husband-and-wife team who care for dogs in our Elkhorn home. Alex works remotely, so we can plan breaks and meals around your dog’s routine. At a meet-and-greet, you can see where your dog will stay and introduce them to George and Milo.</p>
          </div>
          <MeetTheDogs />
        </div>
      </section>

      <GuestsAndReviews />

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
