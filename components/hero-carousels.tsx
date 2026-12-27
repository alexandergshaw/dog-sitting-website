"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { respond } from "./interaction-motion";
import { SitePhoto } from "@/components/site-photo";
import { roverUrl } from "@/lib/site";
import type { CustomerReview } from "@/lib/site-editor";
import type { Photo } from "@/lib/site-photos";

function useCarousel(items: readonly { id: string }[]) {
  const [selected, setSelected] = useState<string>();
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const indexOf = (id: string | undefined) => Math.max(0, items.findIndex(item => item.id === id));
  const index = indexOf(selected);
  const multiple = items.length > 1;
  const slide = useRef<HTMLDivElement>(null);
  const direction = useRef(0);

  useLayoutEffect(() => {
    const frame = slide.current;
    if (!frame || !direction.current) return;
    const forward = direction.current > 0;
    direction.current = 0;
    const image = frame.querySelector("img");
    if (!image) return respond(frame, forward ? "next" : "previous");
    const show = () => respond(image, forward ? "photoNext" : "photoPrevious");
    if (image.complete && image.naturalWidth) return show();
    image.addEventListener("load", show, { once: true });
    return () => image.removeEventListener("load", show);
  }, [index]);

  function move(delta: number) {
    if (!multiple) return;
    direction.current = delta;
    setSelected(previous => items[(indexOf(previous) + delta + items.length) % items.length].id);
  }

  function startSwipe(event: PointerEvent) {
    if (multiple && event.isPrimary && event.pointerType === "touch") {
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  }

  function finishSwipe(event: PointerEvent) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    pointer.current = null;
    const horizontal = event.clientX - start.x;
    const vertical = event.clientY - start.y;
    if (Math.abs(horizontal) >= 44 && Math.abs(horizontal) > 1.5 * Math.abs(vertical)) {
      move(horizontal < 0 ? 1 : -1);
    }
  }

  return {
    index,
    slide,
    move,
    multiple,
    changed: items[index]?.id === selected && selected !== undefined,
    position: `${index + 1} of ${items.length}`,
    swipe: {
      onPointerDown: startSwipe,
      onPointerUp: finishSwipe,
      onPointerCancel: () => { pointer.current = null; },
    },
  };
}

function CarouselControls({ kind, index, total, onMove, announcement }: {
  kind: "Photo" | "Review"; index: number; total: number; onMove: (delta: number) => void; announcement: string;
}) {
  return (
    <div className="hero-carousel-controls">
      <button type="button" aria-label={`Previous ${kind}`} onClick={() => onMove(-1)}><span aria-hidden="true">‹</span></button>
      <span aria-hidden="true" className="hero-carousel-position">{index + 1} / {total}</span>
      <button type="button" aria-label={`Next ${kind}`} onClick={() => onMove(1)}><span aria-hidden="true">›</span></button>
      <span className="sr-only" role="status" aria-atomic="true">{announcement}</span>
    </div>
  );
}

export function HeroPhotos({ photos, hasGallery }: { photos: Photo[]; hasGallery: boolean }) {
  const { index, slide, move, multiple, changed, position, swipe } = useCarousel(photos);
  const photo = photos[index];
  if (!photo) return null;

  return (
    <div className="hero-photo" role={multiple ? "group" : undefined} aria-roledescription={multiple ? "carousel" : undefined}
      aria-label={multiple ? "Dog Photos" : undefined}>
      <figure className="hero-photo-slide" role={multiple ? "group" : undefined} aria-roledescription={multiple ? "slide" : undefined}
        aria-label={multiple ? position : undefined}>
        <div ref={slide} className={multiple ? "hero-photo-frame hero-swipe" : "hero-photo-frame"} {...swipe}>
          <SitePhoto photo={photo} fill preload={index === 0} sizes="(max-width: 760px) 92vw, (max-width: 1300px) 56vw, 710px" />
        </div>
        <figcaption aria-hidden={!photo.caption || undefined}>{photo.caption || photo.alt}</figcaption>
      </figure>
      {(multiple || hasGallery) && <div className="hero-carousel-bar">
        {multiple && <CarouselControls kind="Photo" index={index} total={photos.length} onMove={move}
          announcement={changed ? `Photo ${position}. ${photo.alt}` : ""} />}
        {hasGallery && <a className="text-link hero-carousel-link" href="#guest-photos">All Photos</a>}
      </div>}
    </div>
  );
}

function reviewExcerpt(quote: string) {
  const limit = 160;
  const characters = Array.from(quote);
  if (characters.length <= limit) return { text: quote, shortened: false };
  const prefix = characters.slice(0, limit + 1).join("");
  const end = prefix.search(/\s+\S*$/u);
  const text = end > limit / 2 ? prefix.slice(0, end) : characters.slice(0, limit).join("");
  return { text: text.trimEnd() + "…", shortened: true };
}

export function HeroReviews({ reviews }: { reviews: CustomerReview[] }) {
  const { index, slide, move, multiple, changed, position, swipe } = useCarousel(reviews);
  const review = reviews[index];
  if (!review) return null;
  const { text, shortened } = reviewExcerpt(review.quote);

  return (
    <div className="hero-review" role={multiple ? "group" : undefined} aria-roledescription={multiple ? "carousel" : undefined}
      aria-label={multiple ? "Customer Reviews" : undefined}>
      <div ref={slide} role={multiple ? "group" : undefined} aria-roledescription={multiple ? "slide" : undefined}
        aria-label={multiple ? position : undefined}>
        <article data-review-id={review.id}>
          <blockquote className={multiple ? "hero-swipe" : undefined} {...swipe}>“{text}”</blockquote>
          <footer><strong>{review.author}</strong>
            {review.service && <span>{review.service}</span>}
            {review.source && <a className="review-source" href={review.source}>{review.source === roverUrl ? "on Rover" : "Review Source"}</a>}
          </footer>
        </article>
      </div>
      <div className="hero-carousel-bar">
        {multiple && <CarouselControls kind="Review" index={index} total={reviews.length} onMove={move}
          announcement={changed ? `Review ${position}, ${review.author}. ${text}` : ""} />}
        <a className="text-link hero-carousel-link" href={shortened ? `#review-${review.id}` : "#reviews"}>
          {shortened ? "Read Full Review" : "All Reviews"}
        </a>
      </div>
    </div>
  );
}
