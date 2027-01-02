"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { DenIllustration } from "./den-illustration";
import { illustrate } from "./illustration-motion";
import { careOptions } from "@/lib/site";
import type { CareService } from "@/lib/availability";

const preference = () => window.matchMedia?.("(prefers-reduced-motion: no-preference)");
function subscribe(notify: () => void) {
  const motion = preference();
  motion?.addEventListener?.("change", notify);
  return () => motion?.removeEventListener?.("change", notify);
}
function canReplay() {
  const motion = preference();
  return !!motion?.matches && typeof motion.addEventListener === "function" && typeof Element.prototype.animate === "function";
}

function ServicePicture({ service }: { service: CareService }) {
  const enabled = useSyncExternalStore(subscribe, canReplay, () => false);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  return <div className="care-picture">
    <DenIllustration scene={service} />
    {enabled && <button type="button" className="care-art-play"
      aria-label={service === "daycare" ? "Play George and Milo’s tail wags" : "Play George and Milo’s sleepy Z’s"}
      onClick={() => {
        stop.current?.();
        stop.current = illustrate(service);
      }} />}
  </div>;
}

export function CareOptions({ rates }: { rates: Record<CareService, string> }) {
  return (
    <div className="care-list">
      {careOptions.map((care) => (
        <article className="care-card" key={care.service}>
          <ServicePicture service={care.service} />
          <h3>{care.title}</h3>
          <p>
            <span className="desktop-copy">{care.description}</span>
            <span className="mobile-copy">{care.service === "daycare" ? "One-time or weekly." : "In-home overnight care."}</span>
          </p>
          <dl className="care-rate"><dt>Per Dog</dt><dd>{rates[care.service]}</dd></dl>
          <a className="text-link" href={`#availability-${care.service}`}>
            {care.service === "daycare" ? "Request Daycare" : "Request Boarding"}
          </a>
        </article>
      ))}
    </div>
  );
}
