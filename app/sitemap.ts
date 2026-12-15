import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/services", "/about", "/pricing", "/contact"].map((route) => ({
    url: `${siteUrl}${route}`,
  }));
}
