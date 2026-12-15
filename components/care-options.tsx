import { careOptions } from "@/lib/site";

export function CareOptions() {
  return (
    <div className="care-list">
      {careOptions.map((care) => (
        <article className="care-card" key={care.title}>
          <h3>{care.title}</h3>
          <p>{care.description}</p>
        </article>
      ))}
    </div>
  );
}
