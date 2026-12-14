import type { MetadataRoute } from "next";
import { privateRoutes, publicSite } from "../../site-config";

export default function robots(): MetadataRoute.Robots {
  const { origin, indexable } = publicSite();
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: privateRoutes }, sitemap: `${origin}/sitemap.xml` };
}
