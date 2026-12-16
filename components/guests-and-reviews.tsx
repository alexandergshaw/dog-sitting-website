import { SitePhoto } from "@/components/site-photo";
import { roverUrl } from "@/lib/site";
import type { CustomerReview } from "@/lib/site-editor";
import type { Photo } from "@/lib/site-photos";

export function GuestsAndReviews({ photos, reviews }: { photos: Photo[]; reviews: CustomerReview[] }) {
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

        {reviews.length > 0 && <section className="reviews-section" aria-labelledby="review-title">
          <header className="guest-header">
            <h2 id="review-title">Customer Reviews</h2>
            <a className="text-link" href={roverUrl}>Read Reviews on Rover</a>
          </header>
          <div className="review-grid">
            {reviews.map((review) => (
              <article className="review-card" key={review.id} data-review-id={review.id}>
                <blockquote>“{review.quote}”</blockquote>
                <footer>
                  <strong>{review.author}</strong>{review.service && <span>{review.service}</span>}
                  {review.source && <a href={review.source}>{review.source === roverUrl ? "Rover Review" : "Review Source"}</a>}
                </footer>
              </article>
            ))}
          </div>
        </section>}
      </div>
    </section>
  );
}
