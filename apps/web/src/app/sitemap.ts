import type { MetadataRoute } from "next";
import { publicSite } from "../../site-config";

export default function sitemap(): MetadataRoute.Sitemap {
  const { origin, indexable } = publicSite();
  return indexable && origin ? [{ url: `${origin}/` }] : [];
}
