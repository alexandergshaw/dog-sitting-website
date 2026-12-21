"use client";

import { careOptions } from "@/lib/site";
import type { CareService } from "@/lib/availability";

export function CareOptions({ rates }: { rates: Record<CareService, string> }) {
  return (
    <div className="care-list">
      {careOptions.map((care) => (
        <article className="care-card" key={care.service}>
          <h3>{care.title}</h3>
          <p>
            <span className="desktop-copy">{care.description}</span>
            <span className="mobile-copy">{care.service === "daycare" ? "One-time or weekly." : "In-home overnight care."}</span>
          </p>
          <dl className="care-rate"><dt>Per Dog</dt><dd>{rates[care.service]}</dd></dl>
          <a className="text-link" href="#availability" onClick={() => window.dispatchEvent(new CustomEvent("booking-service", {
            detail: care.service,
          }))}>
            {care.service === "daycare" ? "Check Daycare Dates" : "Check Boarding Dates"}
          </a>
        </article>
      ))}
    </div>
  );
}
