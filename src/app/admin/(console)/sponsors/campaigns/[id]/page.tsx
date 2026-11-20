import { notFound } from "next/navigation";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { createCreative, createPlacement, decideCreative, setCampaignStatus, setLegalHold, setPlacementStatus, uploadCampaignDocument } from "@/modules/advertising/admin-actions";
import { formatDate, formatUsd } from "@/lib/utils";

export const metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaffPage("sponsors.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = ctx.supabase;
  const { data: c } = await db.from("campaigns").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: sponsor }, { data: creatives }, { data: placements }, { data: docs }, { data: slots }] = await Promise.all([
    db.from("sponsors").select("*").eq("id", c.sponsor_id).single(),
    db.from("creative_revisions").select("*").eq("campaign_id", id).order("version", { ascending: false }),
    db.from("placements").select("*").eq("campaign_id", id).order("starts_at"),
    db.from("campaign_documents").select("*").eq("campaign_id", id).order("uploaded_at", { ascending: false }),
    db.from("placement_slots").select("*"),
  ]);
  const pids = (placements ?? []).map((p) => p.id);
  const { data: stats } = pids.length ? await db.from("aggregate_analytics").select("metric, dimension, count, day").in("dimension", pids) : { data: [] };
  const tot = (pid: string, m: string) => (stats ?? []).filter((s) => s.dimension === pid && s.metric === m).reduce((a, s) => a + Number(s.count), 0);
  const manage = ctx.permissions.has("sponsors.manage");
  const approvedCreatives = (creatives ?? []).filter((x) => x.status === "approved");
  const retentionUntil = new Date(new Date(c.last_disseminated_at ?? c.ends_at) > new Date(c.ends_at) ? c.last_disseminated_at! : c.ends_at);
  retentionUntil.setMonth(retentionUntil.getMonth() + c.retention_months);
  const live = c.status === "approved" && new Date(c.starts_at) <= new Date() && new Date() < new Date(c.ends_at);

  return (
    <>
      <AdminTitle title={c.name} intro={<>{sponsor?.display_name} · <StatusBadge status={c.status} /> {live && <Badge tone="success">in flight</Badge>} {c.is_demo && <Badge tone="danger">demo fixture</Badge>}</>} actions={<a href={`/admin/export/campaign/${id}`} className="inline-flex h-10 items-center rounded-lg bg-navy px-4 text-sm font-semibold text-paper">Export campaign record (CSV)</a>} />
      {sponsor?.verification_status !== "verified" && <Alert tone="warning" className="mb-6">The sponsor isn&apos;t verified. Nothing will render until identity is verified and the campaign is approved.</Alert>}
      {sponsor?.is_mortgage_advertiser && <Alert tone="warning" title="Mortgage product advertising" className="mb-6">Creative that states credit terms must carry the disclosures required by law and be reviewed by qualified counsel before approval. A general educational disclaimer does not replace them.</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <dl className="space-y-2 rounded-xl border border-line bg-white p-4 text-sm lg:col-span-2">
          <div><dt className="font-semibold">Fixed fee</dt><dd className="num">{formatUsd(c.fixed_fee_cents / 100)}</dd></div>
          <div><dt className="font-semibold">Pricing basis</dt><dd>{c.pricing_basis}</dd></div>
          <div><dt className="font-semibold">Deliverables</dt><dd>{c.deliverables}</dd></div>
          <div><dt className="font-semibold">Dates</dt><dd>{formatDate(c.starts_at)} – {formatDate(c.ends_at)}</dd></div>
          <div><dt className="font-semibold">Dissemination</dt><dd>{c.first_disseminated_at ? `${formatDate(c.first_disseminated_at)} – ${formatDate(c.last_disseminated_at)}` : "Not yet shown"}</dd></div>
          <div><dt className="font-semibold">Retention</dt><dd>{c.retention_months} months after last dissemination → at least until {formatDate(retentionUntil)}{c.covered_mortgage_advertising && " (covered mortgage advertising)"}{c.legal_hold && <> · <strong>Legal hold:</strong> {c.legal_hold_reason}</>}</dd></div>
          {c.suspended_reason && <div><dt className="font-semibold">Suspension</dt><dd>{formatDate(c.suspended_at)} — {c.suspended_reason}</dd></div>}
        </dl>
        {manage && (
          <div className="space-y-4 rounded-xl border border-line bg-white p-4">
            <ActionForm action={setCampaignStatus} submitLabel="Update status" variant="navy" className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <Field id="status" label="Campaign status">{(a) => <Select {...a} name="status" defaultValue={c.status}><option value="draft">Draft</option><option value="approved">Approved (renders during its dates)</option><option value="suspended">Suspended (stops immediately)</option><option value="ended">Ended</option></Select>}</Field>
              <Field id="reason" label="Reason (required for suspension)" optional>{(a) => <Input {...a} name="reason" />}</Field>
            </ActionForm>
            <ActionForm action={setLegalHold} submitLabel={c.legal_hold ? "Release legal hold" : "Apply legal hold"} variant="secondary" className="space-y-3 border-t border-line pt-4">
              <input type="hidden" name="id" value={id} /><input type="hidden" name="hold" value={c.legal_hold ? "false" : "true"} />
              {!c.legal_hold && <Field id="hold-reason" label="Hold reason">{(a) => <Input {...a} name="reason" />}</Field>}
            </ActionForm>
          </div>
        )}
      </div>

      <h2 className="mb-3 mt-10 text-xl font-semibold">Creative versions</h2>
      {!creatives?.length ? <Empty>No creative yet.</Empty> : (
        <ul className="space-y-3">{creatives.map((cr) => (
          <li key={cr.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">v{cr.version}</span><StatusBadge status={cr.status} /><Badge>{cr.label_type === "sponsored_by" ? `Sponsored by ${sponsor?.display_name}` : "Advertisement"}</Badge></div>
            <p className="mt-2 font-display text-lg font-semibold">{cr.headline}</p><p className="text-sm">{cr.body}</p>
            <p className="mt-1 text-xs text-muted">→ {cr.destination_url}{cr.image_path && ` · image: ${cr.image_alt}`}</p>
            {cr.disclosure_text && <p className="mt-1 text-xs text-muted">Disclosure: {cr.disclosure_text}</p>}
            {cr.decided_at && <p className="mt-1 text-xs text-muted">{cr.status} {formatDate(cr.decided_at)}{cr.decision_notes && ` — ${cr.decision_notes}`}</p>}
            {manage && cr.status !== "retired" && cr.status !== "rejected" && (
              <ActionForm action={decideCreative} submitLabel="Record decision" variant="secondary" className="mt-3 flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={cr.id} />
                <Field id={`d-${cr.id}`} label="Decision">{(a) => <Select {...a} name="decision">{cr.status === "pending" && <><option value="approved">Approve</option><option value="rejected">Reject</option></>}<option value="retired">Retire</option></Select>}</Field>
                <Field id={`dn-${cr.id}`} label="Notes" optional>{(a) => <Input {...a} name="notes" />}</Field>
              </ActionForm>
            )}
          </li>
        ))}</ul>
      )}

      <h2 className="mb-3 mt-10 text-xl font-semibold">Placements & delivery</h2>
      <p className="mb-3 text-sm text-muted">“Rendered” counts page loads that included the unit (deduplicated per browser tab, bots and GPC/DNT excluded). It is not a viewable-impression measurement. “Clicks” are sponsored-link redirects, limited to 5 per network per hour.</p>
      {!placements?.length ? <Empty>No placements scheduled.</Empty> : (
        <Table caption="Placements"><thead><tr><th className={th}>Slot</th><th className={th}>Creative</th><th className={th}>Window</th><th className={th}>Status</th><th className={th}>Rendered</th><th className={th}>Clicks</th><th className={th}></th></tr></thead>
          <tbody>{placements.map((p) => (
            <tr key={p.id}>
              <td className={td}>{slots?.find((s) => s.key === p.slot_key)?.name}</td><td className={td}>v{creatives?.find((x) => x.id === p.creative_revision_id)?.version}</td>
              <td className={td}>{formatDate(p.starts_at)} – {formatDate(p.ends_at)}</td><td className={td}><StatusBadge status={p.status} /></td>
              <td className={`${td} num`}>{tot(p.id, "placement_rendered")}</td><td className={`${td} num`}>{tot(p.id, "placement_clicked")}</td>
              <td className={td}>{manage && p.status !== "ended" && (
                <ActionForm action={setPlacementStatus} submitLabel={p.status === "suspended" ? "Resume" : "Suspend now"} variant={p.status === "suspended" ? "secondary" : "danger"} className="space-y-1">
                  <input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value={p.status === "suspended" ? "scheduled" : "suspended"} />
                </ActionForm>
              )}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}

      <h2 className="mb-3 mt-10 text-xl font-semibold">Records</h2>
      {!docs?.length ? <Empty>No documents uploaded.</Empty> : (
        <ul className="space-y-1 text-sm">{docs.map((d) => <li key={d.id}><a href={`/admin/files/${d.id}`} className="text-teal-dark underline">{d.file_name}</a> <span className="text-muted">· {d.kind.replace(/_/g, " ")} · {formatDate(d.uploaded_at)}</span></li>)}</ul>
      )}

      {manage && (
        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          <section className="rounded-xl border border-line bg-white p-5">
            <h3 className="text-lg font-semibold">New creative version</h3>
            <ActionForm action={createCreative} submitLabel="Save creative" className="mt-3 space-y-3">
              <input type="hidden" name="campaign_id" value={id} />
              <Field id="label_type" label="Label">{(a) => <Select {...a} name="label_type"><option value="sponsored_by">Sponsored by {sponsor?.display_name}</option><option value="advertisement">Advertisement</option></Select>}</Field>
              <Field id="headline" label="Headline">{(a) => <Input {...a} name="headline" required maxLength={120} />}</Field>
              <Field id="body" label="Body">{(a) => <Textarea {...a} name="body" rows={3} required maxLength={400} />}</Field>
              <Field id="destination_url" label="Approved destination (https)">{(a) => <Input {...a} name="destination_url" type="url" required />}</Field>
              <Field id="disclosure_text" label="Disclosure text" optional>{(a) => <Textarea {...a} name="disclosure_text" rows={2} />}</Field>
              <Field id="image" label="Image" optional hint="PNG, JPEG, or WebP up to 5 MB. No SVG or scripts.">{(a) => <input {...a} name="image" type="file" accept="image/png,image/jpeg,image/webp" className="block text-sm" />}</Field>
              <Field id="image_alt" label="Image alt text" optional>{(a) => <Input {...a} name="image_alt" maxLength={300} />}</Field>
            </ActionForm>
          </section>
          <section className="rounded-xl border border-line bg-white p-5">
            <h3 className="text-lg font-semibold">Schedule placement</h3>
            {!approvedCreatives.length ? <p className="mt-2 text-sm text-muted">Approve a creative version first.</p> : (
              <ActionForm action={createPlacement} submitLabel="Schedule" className="mt-3 space-y-3">
                <input type="hidden" name="campaign_id" value={id} />
                <Field id="slot_key" label="Slot">{(a) => <Select {...a} name="slot_key">{slots?.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select>}</Field>
                <Field id="creative_revision_id" label="Creative">{(a) => <Select {...a} name="creative_revision_id">{approvedCreatives.map((x) => <option key={x.id} value={x.id}>v{x.version} — {x.headline}</option>)}</Select>}</Field>
                <Field id="p_starts" label="Starts">{(a) => <Input {...a} name="starts_at" type="datetime-local" required />}</Field>
                <Field id="p_ends" label="Ends">{(a) => <Input {...a} name="ends_at" type="datetime-local" required />}</Field>
              </ActionForm>
            )}
          </section>
          <section className="rounded-xl border border-line bg-white p-5">
            <h3 className="text-lg font-semibold">Upload record</h3>
            <ActionForm action={uploadCampaignDocument} submitLabel="Upload privately" className="mt-3 space-y-3">
              <input type="hidden" name="campaign_id" value={id} />
              <Field id="kind" label="Type">{(a) => <Select {...a} name="kind"><option value="pricing_support">Pricing support</option><option value="agreement">Agreement</option><option value="approval_record">Approval record</option><option value="supporting_material">Supporting material</option></Select>}</Field>
              <Field id="file" label="File" hint="PDF, PNG, JPEG, or WebP up to 10 MB.">{(a) => <input {...a} name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required className="block text-sm" />}</Field>
            </ActionForm>
          </section>
        </div>
      )}
    </>
  );
}
