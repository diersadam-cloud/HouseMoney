import type { MetadataRoute } from "next";
import { SITE, isIndexable } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/go/", "/newsletter/", "/unsubscribe"] }],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
