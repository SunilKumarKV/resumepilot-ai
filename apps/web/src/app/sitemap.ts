import type { MetadataRoute } from "next";
import { publicPages, publicSite } from "../../site-config";

export default function sitemap(): MetadataRoute.Sitemap {
  const { origin, indexable } = publicSite();
  return indexable && origin ? publicPages().map((path) => ({ url: new URL(path, origin).href })) : [];
}
