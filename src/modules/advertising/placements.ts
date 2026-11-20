import "server-only";
import { publicClient } from "@/lib/supabase/public";
import { SITE } from "@/config/site";

export type LivePlacement = {
  placementId: string;
  labelType: "advertisement" | "sponsored_by";
  sponsorName: string;
  headline: string;
  body: string;
  imageUrl: string | null;
  imageAlt: string | null;
  disclosure: string | null;
  isDemo: boolean;
};

/** Approved, live placement for a slot (or null). Demo placements never render in production. */
export async function getLivePlacement(slot: string): Promise<LivePlacement | null> {
  const { data, error } = await publicClient().rpc("get_live_placement", { p_slot: slot });
  if (error || !data || data.length === 0) return null;
  const p = data[0]!;
  if (p.is_demo && SITE.appEnv === "production") return null;
  return {
    placementId: p.placement_id,
    labelType: p.label_type === "sponsored_by" ? "sponsored_by" : "advertisement",
    sponsorName: p.sponsor_name,
    headline: p.headline,
    body: p.body,
    imageUrl: p.image_path
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-media/${p.image_path.split("/").map(encodeURIComponent).join("/")}`
      : null,
    imageAlt: p.image_alt,
    disclosure: p.disclosure_text,
    isDemo: p.is_demo,
  };
}
