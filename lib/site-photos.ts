import type Image from "next/image";

export const photoPlacements = ["hero", "george", "milo"] as const;
export type PhotoPlacement = typeof photoPlacements[number];
export type Photo = { id: string; src: string; alt: string; caption?: string; focalPoint?: string; uploaded?: true };
export type PhotoLibrary = {
  uploaded: Photo[];
  selected: Record<PhotoPlacement, string> & { gallery: string[] };
};

export const defaultPhotos: Photo[] = [
  { id: "george-on-deck", src: "/dogs/george-and-milo.webp", alt: "George and Milo resting in two wicker chairs on the sunny deck", caption: "George and Milo on the deck.", focalPoint: "50% 30%" },
  { id: "george-solo-on-deck", src: "/dogs/george-on-deck.webp", alt: "George, our Basset Hound, resting in a wicker chair on the deck", caption: "George on the deck at our home in Elkhorn.", focalPoint: "50% 43%" },
  { id: "george", src: "/dogs/george.webp", alt: "George, a brown-and-white Basset Hound, lying in the grass", caption: "George in the yard.", focalPoint: "50% 36%" },
  { id: "milo", src: "/dogs/milo.webp", alt: "Milo, a small white Maltese, standing on a cream cushion", caption: "Milo on his cushion.", focalPoint: "50% 33%" },
  { id: "guest-on-deck", src: "/dogs/guest-on-deck.webp", alt: "A small black-and-gray dog looking up from the deck", caption: "A guest out on the deck.", focalPoint: "65% 52%" },
  { id: "guest-portrait", src: "/dogs/guest-portrait.webp", alt: "A small tan-and-white dog looking up from the sunny floor", caption: "A guest enjoying a sunny spot indoors.", focalPoint: "80% 50%" },
  { id: "guests-resting", src: "/dogs/guests-resting.webp", alt: "Two dogs resting together on a soft pink blanket", caption: "Two guests sharing a blanket.", focalPoint: "50% 40%" },
  { id: "guest-by-window", src: "/dogs/guest-by-window.webp", alt: "A curly-coated dog resting in the daylight beside a window", caption: "A guest resting by the window.", focalPoint: "80% 50%" },
];

export const defaultLibrary: PhotoLibrary = {
  uploaded: [],
  selected: {
    hero: "george-on-deck",
    george: "george",
    milo: "milo",
    gallery: ["guest-on-deck", "guest-portrait", "guests-resting", "guest-by-window"],
  },
};

export function publicPhotos({ uploaded, selected }: PhotoLibrary) {
  const photos = new Map([...defaultPhotos, ...uploaded].map((photo) => [photo.id, photo]));
  return {
    hero: photos.get(selected.hero),
    george: photos.get(selected.george),
    milo: photos.get(selected.milo),
    gallery: selected.gallery.flatMap((id) => {
      const photo = photos.get(id);
      return photo ? [photo] : [];
    }),
  };
}

export function photoIsPublic(id: string, selected: PhotoLibrary["selected"]) {
  return photoPlacements.some((placement) => selected[placement] === id) || selected.gallery.includes(id);
}

export type SitePhotoProps = Pick<React.ComponentProps<typeof Image>, "sizes" | "preload" | "fill" | "width" | "height"> & { photo: Photo };
