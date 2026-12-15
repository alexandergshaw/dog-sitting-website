import { availabilityEmail, contactEmail } from "@/lib/site";

export default function ContactPage() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page">
      <section className="contact-layout" aria-labelledby="contact-title">
        <div>
          <h1>Check availability</h1>
          <p className="intro">Email Alex and Sarah about boarding, daycare, or a meet-and-greet in Elkhorn.</p>
          <a className="button" href={availabilityEmail}>Open email draft</a>
          <p className="email-caption"><a className="text-link" href={`mailto:${contactEmail}`}>{contactEmail}</a></p>
        </div>
        <aside className="contact-checklist">
          <h2>What to include</h2>
          <ul>
            <li>Dates and whether you need daycare or boarding</li>
            <li>Your dog’s name, age, and approximate weight</li>
            <li>Feeding, medication, or other care instructions</li>
          </ul>
          <p>We’ll reply by email with availability and next steps.</p>
        </aside>
      </section>
    </main>
  );
}
