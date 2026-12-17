"use client";

import { careOptions } from "@/lib/site";

export function CareOptions() {
  return (
    <div className="care-list">
      {careOptions.map((care) => (
        <article className="care-card" key={care.title}>
          <h3>{care.title}</h3>
          <p>{care.description}</p>
          <a className="text-link" href="#availability" onClick={() => window.dispatchEvent(new CustomEvent("booking-service", {
            detail: care.title === "Doggy Daycare" ? "daycare" : "boarding",
          }))}>
            {care.title === "Doggy Daycare" ? "Check Daycare Dates" : "Check Boarding Dates"}
          </a>
        </article>
      ))}
    </div>
  );
}
