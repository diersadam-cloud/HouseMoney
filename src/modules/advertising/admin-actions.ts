"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { describeError, requireStaffAction, type ActionResult } from "@/modules/staff/session";
import { objectPath, safeFileName, validateUpload } from "@/lib/security/uploads";

const https = z.url({ protocol: /^https$/, error: "Use a full https:// address." });
const wrap = async (fn: () => Promise<ActionResult>): Promise<ActionResult> => {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
};
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => str(fd, k) || null;

export async function createSponsor(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const website = opt(fd, "website");
    if (website && !https.safeParse(website).success) return { ok: false, error: "Website must start with https://" };
    const nmls = opt(fd, "nmls_id");
    if (nmls && !/^\d{1,12}$/.test(nmls)) return { ok: false, error: "NMLS ID must be digits only." };
    const { error } = await ctx.supabase.from("sponsors").insert({
      legal_name: str(fd, "legal_name"), display_name: str(fd, "display_name"), website,
      is_mortgage_advertiser: fd.get("is_mortgage_advertiser") === "on", nmls_id: nmls,
      licensing_notes: opt(fd, "licensing_notes"), default_disclosure: opt(fd, "default_disclosure"),
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/sponsors");
    return { ok: true, message: "Sponsor added as unverified. Verify identity before approving any campaign." };
  });
}

export async function verifySponsor(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const { error } = await ctx.supabase.rpc("sponsor_set_verification", { p_id: z.uuid().parse(fd.get("id")), p_verified: fd.get("verified") === "true", p_notes: str(fd, "notes") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/sponsors");
    return { ok: true, message: "Verification updated." };
  });
}

export async function createCampaign(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: string;
  try {
    const ctx = await requireStaffAction("sponsors.manage");
    const fee = Number(str(fd, "fee").replace(/[$,]/g, ""));
    if (!Number.isFinite(fee) || fee < 0 || fee > 1e9) return { ok: false, error: "Enter the fixed fee in dollars." };
    const starts = new Date(str(fd, "starts_at"));
    const ends = new Date(str(fd, "ends_at"));
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) return { ok: false, error: "End date must be after the start date." };
    const months = Number(str(fd, "retention_months") || "24");
    const { data, error } = await ctx.supabase.from("campaigns").insert({
      sponsor_id: z.uuid().parse(fd.get("sponsor_id")), name: str(fd, "name"), fixed_fee_cents: Math.round(fee * 100),
      pricing_basis: str(fd, "pricing_basis"), deliverables: str(fd, "deliverables"), contract_reference: opt(fd, "contract_reference"),
      starts_at: starts.toISOString(), ends_at: ends.toISOString(), covered_mortgage_advertising: fd.get("covered") === "on", retention_months: months,
    }).select("id").single();
    if (error) return { ok: false, error: describeError(error) };
    id = data.id;
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
  redirect(`/admin/sponsors/campaigns/${id}`);
}

export async function setCampaignStatus(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const id = z.uuid().parse(fd.get("id"));
    const { error } = await ctx.supabase.rpc("campaign_set_status", { p_id: id, p_status: str(fd, "status"), p_reason: str(fd, "reason") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/", "layout");
    return { ok: true, message: str(fd, "status") === "suspended" ? "Suspended. Placements stopped rendering immediately." : "Status updated." };
  });
}

export async function setLegalHold(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const hold = fd.get("hold") === "true";
    if (hold && str(fd, "reason").length < 3) return { ok: false, error: "Give a reason for the legal hold." };
    const { error } = await ctx.supabase.rpc("campaign_set_legal_hold", { p_id: z.uuid().parse(fd.get("id")), p_hold: hold, p_reason: str(fd, "reason") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/sponsors/campaigns/${fd.get("id")}`);
    return { ok: true, message: hold ? "Legal hold applied. Records can't be deleted." : "Legal hold released." };
  });
}

export async function createCreative(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const campaignId = z.uuid().parse(fd.get("campaign_id"));
    const dest = https.safeParse(str(fd, "destination_url"));
    if (!dest.success) return { ok: false, error: "Destination must be an https:// URL." };
    let imagePath: string | null = null;
    const file = fd.get("image");
    if (file instanceof File && file.size > 0) {
      const v = await validateUpload(file, "image");
      if (!v.ok) return { ok: false, error: v.error };
      if (!str(fd, "image_alt")) return { ok: false, error: "Images need alt text." };
      imagePath = objectPath("creatives", campaignId, v.ext);
      const { error: upErr } = await ctx.supabase.storage.from("public-media").upload(imagePath, v.bytes, { contentType: v.mime, upsert: false });
      if (upErr) return { ok: false, error: "Upload failed. Try again." };
      await ctx.supabase.from("media_assets").insert({ bucket: "public-media", object_path: imagePath, mime_type: v.mime, byte_size: v.size, alt_text: str(fd, "image_alt"), purpose: "creative" });
    }
    const { data: last } = await ctx.supabase.from("creative_revisions").select("version").eq("campaign_id", campaignId).order("version", { ascending: false }).limit(1).maybeSingle();
    const { error } = await ctx.supabase.from("creative_revisions").insert({
      campaign_id: campaignId, version: (last?.version ?? 0) + 1, label_type: fd.get("label_type") === "advertisement" ? "advertisement" : "sponsored_by",
      headline: str(fd, "headline"), body: str(fd, "body"), destination_url: dest.data, disclosure_text: opt(fd, "disclosure_text"),
      image_path: imagePath, image_alt: imagePath ? str(fd, "image_alt") : null,
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/sponsors/campaigns/${campaignId}`);
    return { ok: true, message: "Creative version saved as pending approval. Versions are immutable; edits create a new version." };
  });
}

export async function decideCreative(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const { error } = await ctx.supabase.rpc("creative_decide", { p_id: z.uuid().parse(fd.get("id")), p_decision: str(fd, "decision"), p_notes: str(fd, "notes") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/", "layout");
    return { ok: true, message: "Decision recorded." };
  });
}

export async function createPlacement(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const starts = new Date(str(fd, "starts_at"));
    const ends = new Date(str(fd, "ends_at"));
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) return { ok: false, error: "End must be after start." };
    const { error } = await ctx.supabase.from("placements").insert({
      campaign_id: z.uuid().parse(fd.get("campaign_id")), slot_key: str(fd, "slot_key"), creative_revision_id: z.uuid().parse(fd.get("creative_revision_id")),
      starts_at: starts.toISOString(), ends_at: ends.toISOString(),
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/sponsors/campaigns/${fd.get("campaign_id")}`);
    return { ok: true, message: "Placement scheduled. It renders only while the campaign is approved, the creative is approved, the sponsor is verified, and both date windows are open." };
  });
}

export async function setPlacementStatus(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const { error } = await ctx.supabase.rpc("placement_set_status", { p_id: z.uuid().parse(fd.get("id")), p_status: str(fd, "status") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/", "layout");
    return { ok: true, message: "Placement updated." };
  });
}

export async function uploadCampaignDocument(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("sponsors.manage");
    const campaignId = z.uuid().parse(fd.get("campaign_id"));
    const kind = z.enum(["pricing_support", "agreement", "supporting_material", "approval_record"]).parse(fd.get("kind"));
    const file = fd.get("file");
    const v = await validateUpload(file instanceof File ? file : null, "document");
    if (!v.ok) return { ok: false, error: v.error };
    const path = objectPath("campaigns", campaignId, v.ext);
    const { error: upErr } = await ctx.supabase.storage.from("private-files").upload(path, v.bytes, { contentType: v.mime, upsert: false });
    if (upErr) return { ok: false, error: "Upload failed. Try again." };
    const { error } = await ctx.supabase.from("campaign_documents").insert({ campaign_id: campaignId, kind, storage_path: path, file_name: safeFileName((file as File).name), mime_type: v.mime, byte_size: v.size });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/sponsors/campaigns/${campaignId}`);
    return { ok: true, message: "Document stored privately." };
  });
}
