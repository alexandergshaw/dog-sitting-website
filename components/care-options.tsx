import Image from "next/image";
import { careOptions } from "@/lib/site";
import type { CareService } from "@/lib/availability";

export function CareOptions({ rates }: { rates: Record<CareService, string> }) {
  return (
    <div className="care-list">
      {careOptions.map((care) => (
        <article className="care-card" key={care.service}>
          <Image className="den-illustration" alt="" src={`/illustrations/${care.service}.webp`}
            width={576} height={care.service === "daycare" ? 265 : 270} unoptimized />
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
