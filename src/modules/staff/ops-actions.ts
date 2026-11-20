"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { describeError, requireStaffAction, type ActionResult } from "./session";
import { assumptionValuesSchema } from "@/modules/calculators/assumptions/schema";

const wrap = async (fn: () => Promise<ActionResult>): Promise<ActionResult> => {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
};

export async function createAssumptions(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("assumptions.edit");
    let values: unknown;
    try {
      values = JSON.parse(String(fd.get("values") ?? ""));
    } catch {
      return { ok: false, error: "Values must be valid JSON." };
    }
    const parsed = assumptionValuesSchema.safeParse(values);
    if (!parsed.success) return { ok: false, error: `Invalid values: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
    const { error } = await ctx.supabase.rpc("assumptions_create", { p_label: String(fd.get("label") ?? ""), p_values: parsed.data, p_rationale: String(fd.get("rationale") ?? "") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/assumptions");
    return { ok: true, message: "New version saved as pending review. Public defaults are unchanged until it's approved." };
  });
}

export async function decideAssumptions(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("assumptions.approve");
    const approve = fd.get("decision") === "approve";
    const { error } = await ctx.supabase.rpc("assumptions_decide", { p_id: z.uuid().parse(fd.get("id")), p_approve: approve, p_notes: String(fd.get("notes") ?? "") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/", "layout");
    return { ok: true, message: approve ? "Approved. Public calculators now use this snapshot." : "Rejected." };
  });
}

export async function updateInquiry(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("inquiries.manage");
    const status = z.enum(["new", "in_progress", "responded", "closed", "spam"]).parse(fd.get("status"));
    const { error } = await ctx.supabase.rpc("inquiry_update", { p_id: z.uuid().parse(fd.get("id")), p_status: status, p_notes: String(fd.get("notes") ?? "").slice(0, 5000) });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/inquiries");
    return { ok: true, message: "Saved." };
  });
}

export async function requeueEmail(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("outbox.view");
    const { error } = await ctx.supabase.rpc("outbox_requeue", { p_id: z.uuid().parse(fd.get("id")) });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/outbox");
    return { ok: true, message: "Requeued. It will be re-checked against consent and suppression before sending." };
  });
}

export async function addSuppression(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("subscribers.view");
    const email = z.email().max(254).safeParse(String(fd.get("email") ?? "").trim());
    if (!email.success) return { ok: false, error: "Enter a valid email address." };
    const reason = z.enum(["bounce", "complaint", "manual"]).parse(fd.get("reason"));
    const { error } = await ctx.supabase.rpc("suppression_add", { p_email: email.data, p_reason: reason, p_note: String(fd.get("note") ?? "").slice(0, 300) });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/subscribers");
    return { ok: true, message: "Suppressed. Any subscription was ended and no email will be sent to this address." };
  });
}

export async function saveAttribution(_p: ActionResult | null, fd: FormData) {
  return wrap(async () => {
    const ctx = await requireStaffAction("settings.manage");
    const ids = String(fd.get("ids") ?? "").split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    const bad = ids.filter((i) => !/^[a-z0-9-]{2,40}$/.test(i));
    if (bad.length) return { ok: false, error: `Invalid campaign ids: ${bad.join(", ")}. Use 2–40 lowercase letters, digits, or hyphens.` };
    if (ids.length > 200) return { ok: false, error: "Use at most 200 ids." };
    const { error } = await ctx.supabase.from("site_settings").upsert({ key: "attribution.campaign_ids", value: [...new Set(ids)], is_public: true, updated_by: ctx.userId });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/settings");
    return { ok: true, message: "Saved." };
  });
}
