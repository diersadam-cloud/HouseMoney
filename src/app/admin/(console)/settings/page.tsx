import { CheckCircle2, XCircle } from "lucide-react";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Textarea } from "@/components/ui/field";
import { saveAttribution } from "@/modules/staff/ops-actions";
import { businessConfig, missingBusinessFacts } from "@/config/business";
import { emailAvailable } from "@/lib/email/provider";
import { env } from "@/lib/env";

export const metadata = { title: "Settings & launch" };

export default async function SettingsPage() {
  const ctx = await requireStaffPage("settings.manage");
  const db = ctx.supabase;
  const [{ data: attr }, { count: reviewers }, { count: approved }, { count: published }] = await Promise.all([
    db.from("site_settings").select("value").eq("key", "attribution.campaign_ids").maybeSingle(),
    db.from("staff_members").select("user_id", { count: "exact", head: true }).eq("can_review", true).eq("active", true),
    db.from("calculator_assumption_versions").select("id", { count: "exact", head: true }).eq("status", "approved"),
    db.from("published_content").select("content_id", { count: "exact", head: true }).eq("is_demo", false),
  ]);
  const e = env();
  const { errors } = businessConfig();
  const checks: [string, boolean, string][] = [
    ["Business identity configured", missingBusinessFacts().filter((m) => !m.startsWith("LEGAL")).length === 0, missingBusinessFacts().filter((m) => !m.startsWith("LEGAL")).join("; ") || "All set"],
    ["Legal notices approved by counsel", businessConfig().config.legalNoticesApproved, "Set LEGAL_NOTICES_APPROVED=true only after review"],
    ["Email provider and verified sender", e.EMAIL_PROVIDER === "resend" && emailAvailable(), `Provider: ${e.EMAIL_PROVIDER}${e.EMAIL_FROM ? `, from ${e.EMAIL_FROM}` : ""}`],
    ["Worker secret configured", Boolean(e.WORKER_SECRET || e.CRON_SECRET), "WORKER_SECRET / CRON_SECRET for the outbox schedule"],
    ["At least one qualified reviewer", (reviewers ?? 0) > 0, `${reviewers ?? 0} active reviewer(s) with a verified qualification`],
    ["Calculator defaults approved", (approved ?? 0) > 0, "Approve a snapshot in Calculator defaults"],
    ["Real (non-demo) content published", (published ?? 0) > 0, `${published ?? 0} published item(s)`],
    ["Production environment flag", e.APP_ENV === "production", `APP_ENV=${e.APP_ENV}`],
  ];
  return (
    <>
      <AdminTitle title="Settings & launch readiness" intro="Automated checks only — legal, licensing, and privacy review are human decisions recorded in LAUNCH_READINESS.md." />
      <ul className="space-y-2">{checks.map(([label, ok, detail]) => (
        <li key={label} className="flex items-start gap-3 rounded-xl border border-line bg-white p-3">
          {ok ? <CheckCircle2 aria-hidden className="mt-0.5 size-5 text-success" /> : <XCircle aria-hidden className="mt-0.5 size-5 text-danger" />}
          <div><p className="font-semibold">{label} <span className="sr-only">{ok ? "(done)" : "(not done)"}</span></p><p className="text-sm text-muted">{detail}</p></div>
        </li>
      ))}</ul>
      {errors.length > 0 && <p className="mt-4 rounded-xl bg-danger-50 p-3 text-sm text-danger">Invalid configuration ignored: {errors.join("; ")}</p>}
      <section className="mt-10 max-w-2xl rounded-xl border border-line bg-white p-5">
        <h2 className="text-xl font-semibold">YouTube campaign attribution allowlist</h2>
        <p className="mt-1 text-sm text-muted">Only these ids are counted when a visit arrives with <code>?hm=</code> or <code>utm_campaign=</code>. Anything else is ignored; no other URL data is stored.</p>
        <ActionForm action={saveAttribution} submitLabel="Save allowlist" className="mt-4 space-y-3">
          <Field id="ids" label="Campaign ids" hint="Comma or newline separated, e.g. yt-ep01, yt-shorts-escrow">{(a) => <Textarea {...a} name="ids" rows={4} defaultValue={Array.isArray(attr?.value) ? (attr!.value as string[]).join("\n") : ""} className="font-mono text-sm" />}</Field>
        </ActionForm>
      </section>
    </>
  );
}
