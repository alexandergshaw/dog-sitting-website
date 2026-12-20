import Image from "next/image";
import type { SitePhotoProps } from "@/lib/site-photos";

export function SitePhoto({ photo, ...props }: SitePhotoProps) {
  return <Image src={photo.src} alt={photo.alt} unoptimized={photo.uploaded}
    style={photo.focalPoint ? { objectPosition: photo.focalPoint } : undefined} {...props} />;
}
