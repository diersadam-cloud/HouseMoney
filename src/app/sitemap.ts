import type { MetadataRoute } from "next";
import { SITE, isIndexable } from "@/config/site";
import { publicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";

/** Only published, non-demo content. Empty outside production (nothing should be indexed). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isIndexable()) return [];
  const staticPaths = ["/", "/start-here", "/tools", "/tools/mortgage-payment", "/tools/affordability", "/tools/cash-to-close", "/learn", "/videos", "/about", "/editorial-policy", "/advertise", "/privacy", "/terms", "/disclosures"];
  const { data } = await publicClient().from("published_content").select("kind, slug, published_at").eq("is_demo", false);
  return [
    ...staticPaths.map((p) => ({ url: `${SITE.url}${p}` })),
    ...(data ?? []).map((c) => ({ url: `${SITE.url}/${c.kind === "video" ? "videos" : "learn"}/${c.slug}`, lastModified: c.published_at })),
  ];
}
