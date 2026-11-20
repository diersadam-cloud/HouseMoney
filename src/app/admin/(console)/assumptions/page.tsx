import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, StatusBadge } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Input, Textarea } from "@/components/ui/field";
import { createAssumptions, decideAssumptions } from "@/modules/staff/ops-actions";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Calculator defaults" };

export default async function AssumptionsPage() {
  const ctx = await requireStaffPage("content.view");
  const { data: versions } = await ctx.supabase.from("calculator_assumption_versions").select("*").order("created_at", { ascending: false });
  const latest = versions?.[0];
  return (
    <>
      <AdminTitle title="Calculator defaults" intro="Public calculators start from the approved snapshot. Snapshots are immutable: changing a default means creating a new version that a reviewer (not its author) must approve. Formula changes are code changes and need code review plus passing financial tests." />
      <ul className="space-y-4">
        {versions?.map((v) => (
          <li key={v.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center gap-3"><span className="font-mono font-semibold">{v.version_label}</span><StatusBadge status={v.status} /><span className="text-sm text-muted">created {formatDate(v.created_at)}</span>{v.decided_at && <span className="text-sm text-muted">· decided {formatDate(v.decided_at)} by {v.decided_by_name}</span>}</div>
            <p className="mt-2 text-sm">{v.rationale}</p>
            <details className="mt-2"><summary className="cursor-pointer text-sm text-teal-dark">Values</summary><pre className="mt-2 max-h-80 overflow-auto rounded bg-paper-200 p-3 text-xs">{JSON.stringify(v.values, null, 2)}</pre></details>
            {v.status === "pending_review" && ctx.permissions.has("assumptions.approve") && (
              v.created_by === ctx.userId ? <p className="mt-3 text-sm text-muted">You created this version; another reviewer must decide.</p> : (
                <ActionForm action={decideAssumptions} submitLabel="Record decision" className="mt-4 space-y-3">
                  <input type="hidden" name="id" value={v.id} />
                  <div className="flex gap-4 text-sm"><label className="flex gap-2"><input type="radio" name="decision" value="approve" defaultChecked className="accent-teal" />Approve for public use</label><label className="flex gap-2"><input type="radio" name="decision" value="reject" className="accent-teal" />Reject</label></div>
                  <Field id={`n-${v.id}`} label="Notes" optional>{(a) => <Input {...a} name="notes" maxLength={2000} />}</Field>
                </ActionForm>
              ))}
          </li>
        ))}
      </ul>
      {ctx.permissions.has("assumptions.edit") && (
        <section className="mt-10 rounded-xl border border-line bg-white p-5">
          <h2 className="text-xl font-semibold">Propose a new version</h2>
          <ActionForm action={createAssumptions} submitLabel="Save as pending review" className="mt-4 space-y-4">
            <Field id="label" label="Version label" hint="e.g. v2027.01-illustrative">{(a) => <Input {...a} name="label" required pattern="[A-Za-z0-9._-]{3,60}" className="font-mono" />}</Field>
            <Field id="rationale" label="Rationale" hint="Why these values, and where any figures come from.">{(a) => <Textarea {...a} name="rationale" rows={3} required minLength={10} />}</Field>
            <Field id="values" label="Values (JSON)" hint="Validated against the calculator schema before saving.">{(a) => <Textarea {...a} name="values" rows={18} className="font-mono text-xs" defaultValue={latest ? JSON.stringify(latest.values, null, 2) : ""} />}</Field>
          </ActionForm>
        </section>
      )}
    </>
  );
}
