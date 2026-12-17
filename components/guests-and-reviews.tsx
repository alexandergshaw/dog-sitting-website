import { SitePhoto } from "@/components/site-photo";
import { roverUrl } from "@/lib/site";
import type { CustomerReview } from "@/lib/site-editor";
import type { Photo } from "@/lib/site-photos";

export function GuestsAndReviews({ photos, reviews }: { photos: Photo[]; reviews: CustomerReview[] }) {
  if (photos.length === 0 && reviews.length === 0) return null;

  return (
    <div className="guest-band">
      <div className="site-wrap guest-inner">
        {reviews.length > 0 && <section id="reviews" tabIndex={-1} className="reviews-section" aria-labelledby="review-title">
          <header className="guest-header">
            <h2 id="review-title">Customer Reviews</h2>
            <a className="text-link" href={roverUrl}>Read Reviews on Rover</a>
          </header>
          <div className="review-grid">
            {reviews.map((review) => (
              <article className="review-card" key={review.id} id={`review-${review.id}`} tabIndex={-1} data-review-id={review.id}>
                <blockquote>“{review.quote}”</blockquote>
                <footer>
                  <strong>{review.author}</strong>{review.service && <span>{review.service}</span>}
                  {review.source && <a href={review.source}>{review.source === roverUrl ? "Rover Review" : "Review Source"}</a>}
                </footer>
              </article>
            ))}
          </div>
        </section>}
        {photos.length > 0 && <section id="guest-photos" tabIndex={-1} className="guest-gallery" aria-labelledby="guest-title">
          <header className="guest-header">
            <h2 id="guest-title">Our Guests</h2>
            <a className="text-link" href={roverUrl}>More Photos on Rover</a>
          </header>
          <ul className="guest-photos" aria-label="Guest Dog Photos">
            {photos.map((photo) => (
              <li key={photo.id}>
                <SitePhoto
                  photo={photo}
                  fill
                  sizes="(max-width: 760px) 45vw, (max-width: 1250px) 23vw, 275px"
                />
              </li>
            ))}
          </ul>
        </section>}
      </div>
    </div>
  );
}
