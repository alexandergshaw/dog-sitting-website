import { SitePhoto } from "@/components/site-photo";
import { roverUrl } from "@/lib/site";
import type { Photo } from "@/lib/site-photos";

const reviews = [
  {
    author: "Chris J.",
    service: "Repeat Boarding Client",
    summary: "Chris has booked several stays with Alex and Sarah. The dog’s excitement at drop-off gives Chris confidence in the care.",
  },
  {
    author: "민정 정.",
    service: "Boarding Client",
    summary: "Summer settled in comfortably and played with the other dogs. Photo updates helped his family see how he was doing during the stay.",
  },
  {
    author: "Dina S.",
    service: "Boarding Client",
    summary: "Alex and Sarah sent Dina texts and photos during the stay. Her dog made friends, and she recommended them to other dog owners.",
  },
];

export function GuestsAndReviews({ photos }: { photos: Photo[] }) {
  return (
    <section className="guest-band" aria-labelledby="guest-title">
      <div className="site-wrap guest-inner">
        <header className="guest-header">
          <h2 id="guest-title">Our Guests</h2>
          <a className="text-link" href={roverUrl}>More Photos on Rover</a>
        </header>
        {photos.length > 0 && <ul className="guest-photos" aria-label="Guest Dog Photos">
          {photos.map((photo) => (
            <li key={photo.id}>
              <SitePhoto
                photo={photo}
                fill
                sizes="(max-width: 680px) 45vw, (max-width: 1250px) 23vw, 275px"
              />
            </li>
          ))}
        </ul>}

        <section className="reviews-section" aria-labelledby="review-title">
          <header className="guest-header">
            <div>
              <h2 id="review-title">Customer Reviews</h2>
              <p className="review-source">Summaries of customer reviews on Rover.</p>
            </div>
            <a className="text-link" href={roverUrl}>Read Reviews on Rover</a>
          </header>
          <div className="review-grid">
            {reviews.map((review) => (
              <article className="review-card" key={review.author}>
                <p>{review.summary}</p>
                <footer><strong>{review.author}</strong><span>{review.service}</span></footer>
              </article>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
