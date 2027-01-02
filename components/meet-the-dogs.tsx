import { DenIllustration } from "@/components/den-illustration";
import { SitePhoto } from "@/components/site-photo";
import type { Photo } from "@/lib/site-photos";

const dogs = [
  {
    name: "George",
    breed: "Basset Hound",
    id: "george",
  },
  {
    name: "Milo",
    breed: "Maltese",
    id: "milo",
  },
] as const;

export function MeetTheDogs(photos: { george?: Photo; milo?: Photo }) {
  return (
    <div className="dog-grid">
      {dogs.map((dog) => {
        const photo = photos[dog.id];
        return (
          <figure className="dog-card" key={dog.name}>
            {photo && <div className="dog-portrait">
              <div className="dog-photo">
                <SitePhoto photo={photo} fill sizes="(max-width: 580px) 44vw, 280px" />
              </div>
              <DenIllustration scene={dog.id} />
            </div>}
            <figcaption><strong>{dog.name}</strong><span>{dog.breed}</span></figcaption>
          </figure>
        );
      })}
    </div>
  );
}
