import Image from "next/image";
import { roverUrl } from "@/lib/site";

const photos = [
  { file: "guests-hounds.webp", alt: "Two hounds sitting side by side indoors" },
  { file: "guest-black-dog.webp", alt: "A small black dog relaxing on a blanket" },
  { file: "guest-blue-sweater.webp", alt: "A small tan dog in a blue sweater resting on a rug" },
  { file: "guest-tricolor-dog.webp", alt: "A black, brown, and white dog lounging indoors" },
];

const reviews = [
  { author: "Hannah B.", service: "Daycare", quote: "Alex and Sarah are so great and very flexible!!" },
  { author: "Chris J.", service: "Boarding", quote: "my dog gets so excited when he gets there" },
  { author: "Dina S.", service: "Boarding", quote: "They sent texts and pictures" },
];

export function GuestsAndReviews() {
  return (
    <section className="guest-band" aria-labelledby="guest-title">
      <div className="site-wrap guest-inner">
        <header className="guest-header">
          <h2 id="guest-title">Our guests</h2>
          <a className="text-link" href={roverUrl}>More photos on Rover</a>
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
            <h2 id="review-title">Customer reviews</h2>
            <a className="text-link" href={roverUrl}>Read reviews on Rover</a>
          </header>
          <div className="review-grid">
            {reviews.map((review) => (
              <figure className="review-card" key={review.author}>
                <blockquote><p>“{review.quote}”</p></blockquote>
                <figcaption><strong>{review.author}</strong><span>{review.service}</span></figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
