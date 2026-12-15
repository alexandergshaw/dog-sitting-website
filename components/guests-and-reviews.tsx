import Image from "next/image";
import { roverUrl } from "@/lib/site";

const photos = [
  { file: "guest-on-deck.webp", alt: "A small black-and-gray dog looking up from the deck" },
  { file: "guest-portrait.webp", alt: "A small tan-and-white dog looking up from the sunny floor" },
  { file: "guests-resting.webp", alt: "Two dogs resting together on a soft pink blanket" },
  { file: "guest-by-window.webp", alt: "A curly-coated dog resting in the daylight beside a window" },
];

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

export function GuestsAndReviews() {
  return (
    <section className="guest-band" aria-labelledby="guest-title">
      <div className="site-wrap guest-inner">
        <header className="guest-header">
          <h2 id="guest-title">Our Guests</h2>
          <a className="text-link" href={roverUrl}>More Photos on Rover</a>
        </header>
        <ul className="guest-photos" aria-label="Guest dog photos">
          {photos.map((photo) => (
            <li key={photo.file}>
              <Image
                src={`/dogs/${photo.file}`}
                alt={photo.alt}
                fill
                sizes="(max-width: 680px) 45vw, (max-width: 1250px) 23vw, 275px"
              />
            </li>
          ))}
        </ul>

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
