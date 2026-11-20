import "server-only";
import { publicClient } from "@/lib/supabase/public";
import { SITE } from "@/config/site";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Public content queries. They read ONLY the published snapshot table with the
 * anonymous key, so drafts cannot appear here even by mistake (RLS also denies
 * anon access to every workflow table). Demo fixtures are excluded in production.
 */
export type Published = Database["public"]["Tables"]["published_content"]["Row"];
export type Kind = Database["public"]["Enums"]["content_kind"];
export type SearchRow = Database["public"]["Functions"]["search_published_content"]["Returns"][number];

const hideDemo = () => SITE.appEnv === "production";

export async function getTopics() {
  const { data } = await publicClient().from("content_topics").select("slug, name, description").order("sort_order");
  return data ?? [];
}

export async function getPublished(kind: Kind, slug: string): Promise<Published | null> {
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  let q = publicClient().from("published_content").select("*").eq("kind", kind).eq("slug", slug);
  if (hideDemo()) q = q.eq("is_demo", false);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error("content_unavailable");
  return data;
}

export async function searchPublished(opts: { q?: string; topic?: string; kind?: Kind; limit?: number }): Promise<SearchRow[]> {
  const { data, error } = await publicClient().rpc("search_published_content", {
    p_query: opts.q?.slice(0, 200) || undefined,
    p_topic: opts.topic || undefined,
    p_kind: opts.kind,
    p_limit: opts.limit ?? 50,
  });
  if (error) throw new Error("search_unavailable");
  if (!hideDemo()) return data ?? [];
  // In production, drop demo fixtures (search function returns slugs; filter via snapshot flags).
  const slugs = (data ?? []).map((d) => d.slug);
  if (slugs.length === 0) return [];
  const { data: real } = await publicClient().from("published_content").select("slug, kind").in("slug", slugs).eq("is_demo", false);
  const keep = new Set((real ?? []).map((r) => `${r.kind}:${r.slug}`));
  return (data ?? []).filter((d) => keep.has(`${d.kind}:${d.slug}`));
}

export async function listPublished(kind: Kind, limit = 50) {
  let q = publicClient()
    .from("published_content")
    .select("slug, title, summary, topic, published_at, youtube_id, related_tool, is_demo, sponsorship_disclosure")
    .eq("kind", kind)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (hideDemo()) q = q.eq("is_demo", false);
  const { data, error } = await q;
  if (error) throw new Error("content_unavailable");
  return data ?? [];
}

export async function getPublishedBySlugs(slugs: string[]) {
  if (slugs.length === 0) return [];
  let q = publicClient().from("published_content").select("kind, slug, title, summary, is_demo").in("slug", slugs.slice(0, 20));
  if (hideDemo()) q = q.eq("is_demo", false);
  const { data } = await q;
  return data ?? [];
}

export const TOOL_LINKS: Record<string, { href: string; title: string }> = {
  "mortgage-payment": { href: "/tools/mortgage-payment", title: "Mortgage payment calculator" },
  affordability: { href: "/tools/affordability", title: "Affordability calculator" },
  "cash-to-close": { href: "/tools/cash-to-close", title: "Cash to close estimator" },
};
