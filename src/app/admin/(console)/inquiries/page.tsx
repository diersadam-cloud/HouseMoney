import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Select, Textarea } from "@/components/ui/field";
import { updateInquiry } from "@/modules/staff/ops-actions";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Advertiser inquiries" };

export default async function InquiriesPage() {
  const ctx = await requireStaffPage("inquiries.view");
  const { data } = await ctx.supabase.from("advertiser_inquiries").select("*").order("created_at", { ascending: false }).limit(200);
  return (
    <>
      <AdminTitle title="Advertiser inquiries" intro="Contact details may be used only to respond to the inquiry itself. Records are deleted after the configured retention period." />
      {!data?.length ? <Empty>No inquiries yet.</Empty> : (
        <ul className="space-y-4">
          {data.map((i) => (
            <li key={i.id} className="rounded-xl border border-line bg-white p-5">
              <div className="flex flex-wrap items-center gap-3"><p className="text-lg font-semibold">{i.company}</p><StatusBadge status={i.status} /><span className="text-sm text-muted">{formatDate(i.created_at)}</span></div>
              <p className="mt-1 text-sm">{i.contact_name} · <a href={`mailto:${i.email}`} className="text-teal-dark underline">{i.email}</a>{i.phone && ` · ${i.phone}`}{i.website && <> · <a href={i.website} rel="noopener noreferrer" className="underline">{i.website}</a></>}</p>
              {i.campaign_interests.length > 0 && <p className="mt-1 text-sm text-muted">Interests: {i.campaign_interests.join(", ")}{i.timing && ` · Timing: ${i.timing}`}</p>}
              <p className="mt-3 whitespace-pre-line rounded-lg bg-paper p-3 text-sm">{i.message}</p>
              {ctx.permissions.has("inquiries.manage") && (
                <ActionForm action={updateInquiry} submitLabel="Update" variant="secondary" className="mt-4 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
                  <input type="hidden" name="id" value={i.id} />
                  <Field id={`s-${i.id}`} label="Status">{(a) => <Select {...a} name="status" defaultValue={i.status}>{["new", "in_progress", "responded", "closed", "spam"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</Select>}</Field>
                  <Field id={`n-${i.id}`} label="Internal notes" optional>{(a) => <Textarea {...a} name="notes" rows={1} defaultValue={i.staff_notes ?? ""} />}</Field>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
