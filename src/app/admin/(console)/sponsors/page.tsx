import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { createCampaign, createSponsor, verifySponsor } from "@/modules/advertising/admin-actions";
import { formatDate, formatUsd } from "@/lib/utils";

export const metadata = { title: "Sponsorships" };

export default async function SponsorsPage() {
  const ctx = await requireStaffPage("sponsors.view");
  const [{ data: sponsors }, { data: campaigns }] = await Promise.all([
    ctx.supabase.from("sponsors").select("*").order("created_at", { ascending: false }),
    ctx.supabase.from("campaigns").select("id, name, status, fixed_fee_cents, starts_at, ends_at, legal_hold, is_demo, sponsor_id").order("starts_at", { ascending: false }),
  ]);
  const manage = ctx.permissions.has("sponsors.manage");
  const name = new Map(sponsors?.map((s) => [s.id, s.display_name]));
  return (
    <>
      <AdminTitle title="Sponsorships" intro="Fixed-fee campaigns only. Sponsors never get consumer data or a login. Payment doesn't affect calculators, editorial conclusions, or rankings." />
      <h2 className="mb-3 text-xl font-semibold">Campaigns</h2>
      {!campaigns?.length ? <Empty>No campaigns yet.</Empty> : (
        <Table caption="Campaigns">
          <thead><tr><th className={th}>Campaign</th><th className={th}>Sponsor</th><th className={th}>Status</th><th className={th}>Fixed fee</th><th className={th}>Dates</th></tr></thead>
          <tbody>{campaigns.map((c) => (
            <tr key={c.id}>
              <td className={td}><Link href={`/admin/sponsors/campaigns/${c.id}`} className="font-semibold text-teal-dark underline">{c.name}</Link>{c.is_demo && <Badge tone="danger" className="ml-2">demo</Badge>}{c.legal_hold && <Badge tone="amber" className="ml-2">legal hold</Badge>}</td>
              <td className={td}>{name.get(c.sponsor_id)}</td><td className={td}><StatusBadge status={c.status} /></td>
              <td className={`${td} num`}>{formatUsd(c.fixed_fee_cents / 100)}</td><td className={td}>{formatDate(c.starts_at)} – {formatDate(c.ends_at)}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}

      <h2 className="mb-3 mt-10 text-xl font-semibold">Sponsors</h2>
      {!sponsors?.length ? <Empty>No sponsors yet.</Empty> : (
        <ul className="space-y-3">{sponsors.map((s) => (
          <li key={s.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{s.display_name}</p><StatusBadge status={s.verification_status} />{s.is_demo && <Badge tone="danger">demo</Badge>}{s.is_mortgage_advertiser && <Badge tone="amber">mortgage advertiser</Badge>}</div>
            <p className="text-sm text-muted">{s.legal_name}{s.website && ` · ${s.website}`}{s.nmls_id && ` · NMLS ${s.nmls_id}`}</p>
            {s.verification_notes && <p className="mt-1 text-sm">Verification: {s.verification_notes} ({formatDate(s.verified_at)})</p>}
            {manage && (
              <details className="mt-2"><summary className="cursor-pointer text-sm text-teal-dark">{s.verification_status === "verified" ? "Revoke verification" : "Record identity verification"}</summary>
                <ActionForm action={verifySponsor} submitLabel={s.verification_status === "verified" ? "Mark unverified" : "Mark verified"} variant="secondary" className="mt-3 space-y-3">
                  <input type="hidden" name="id" value={s.id} /><input type="hidden" name="verified" value={s.verification_status === "verified" ? "false" : "true"} />
                  <Field id={`vn-${s.id}`} label="How was identity verified?" hint="e.g. Checked state business registry and NMLS Consumer Access on 2026-11-20; confirmed contact by phone.">{(a) => <Textarea {...a} name="notes" rows={2} required={s.verification_status !== "verified"} />}</Field>
                </ActionForm>
              </details>
            )}
          </li>
        ))}</ul>
      )}

      {manage && (
        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-white p-5">
            <h2 className="text-xl font-semibold">Add sponsor</h2>
            <ActionForm action={createSponsor} submitLabel="Add sponsor" className="mt-4 space-y-4">
              <Field id="legal_name" label="Legal name">{(a) => <Input {...a} name="legal_name" required maxLength={200} />}</Field>
              <Field id="display_name" label="Display name (shown in “Sponsored by”)">{(a) => <Input {...a} name="display_name" required maxLength={120} />}</Field>
              <Field id="website" label="Website" optional>{(a) => <Input {...a} name="website" type="url" placeholder="https://" />}</Field>
              <label className="flex gap-2 text-sm"><input type="checkbox" name="is_mortgage_advertiser" className="accent-teal" /> Advertises mortgage products (requires reviewed disclosures)</label>
              <Field id="nmls_id" label="NMLS ID" optional>{(a) => <Input {...a} name="nmls_id" inputMode="numeric" />}</Field>
              <Field id="licensing_notes" label="Licensing notes" optional>{(a) => <Textarea {...a} name="licensing_notes" rows={2} />}</Field>
              <Field id="default_disclosure" label="Default disclosure text" optional>{(a) => <Textarea {...a} name="default_disclosure" rows={2} />}</Field>
            </ActionForm>
          </section>
          <section className="rounded-xl border border-line bg-white p-5">
            <h2 className="text-xl font-semibold">New campaign</h2>
            {!sponsors?.length ? <p className="mt-2 text-muted">Add a sponsor first.</p> : (
              <ActionForm action={createCampaign} submitLabel="Create draft campaign" className="mt-4 space-y-4">
                <Field id="sponsor_id" label="Sponsor">{(a) => <Select {...a} name="sponsor_id">{sponsors.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}</Select>}</Field>
                <Field id="cname" label="Campaign name">{(a) => <Input {...a} name="name" required maxLength={200} />}</Field>
                <Field id="fee" label="Fixed agreed fee (USD)" hint="Only fixed fees are supported — no per-lead, per-application, per-loan, or per-closing pricing.">{(a) => <Input {...a} name="fee" inputMode="decimal" required />}</Field>
                <Field id="pricing_basis" label="Pricing basis" hint="The documented advertising value and services this fee pays for.">{(a) => <Textarea {...a} name="pricing_basis" rows={2} required minLength={10} />}</Field>
                <Field id="deliverables" label="Deliverables">{(a) => <Textarea {...a} name="deliverables" rows={2} required />}</Field>
                <Field id="contract_reference" label="Contract reference" optional>{(a) => <Input {...a} name="contract_reference" />}</Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field id="starts_at" label="Starts">{(a) => <Input {...a} name="starts_at" type="datetime-local" required />}</Field>
                  <Field id="ends_at" label="Ends">{(a) => <Input {...a} name="ends_at" type="datetime-local" required />}</Field>
                </div>
                <label className="flex gap-2 text-sm"><input type="checkbox" name="covered" className="accent-teal" /> Covered mortgage advertising (record retention applies)</label>
                <Field id="retention_months" label="Retention after last dissemination (months)" hint="Minimum 24.">{(a) => <Input {...a} name="retention_months" type="number" min={24} max={240} defaultValue={24} />}</Field>
              </ActionForm>
            )}
          </section>
        </div>
      )}
    </>
  );
}
