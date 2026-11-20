import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { inviteStaff, resetStaffMfa, setStaffActive, updateStaff } from "@/modules/staff/staff-actions";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Staff" };

function MemberFields({ d }: { d?: { email?: string; display_name?: string; role?: string; can_publish?: boolean; can_review?: boolean; review_qualification?: string | null } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id={`email-${d?.email ?? "new"}`} label="Email">{(a) => <Input {...a} name="email" type="email" defaultValue={d?.email} readOnly={Boolean(d)} required />}</Field>
      <Field id={`name-${d?.email ?? "new"}`} label="Display name">{(a) => <Input {...a} name="display_name" defaultValue={d?.display_name} required />}</Field>
      <Field id={`role-${d?.email ?? "new"}`} label="Role">{(a) => (
        <Select {...a} name="role" defaultValue={d?.role ?? "editor"}><option value="editor">Editor</option><option value="reviewer">Reviewer</option><option value="owner">Owner</option></Select>
      )}</Field>
      <fieldset className="space-y-2 text-sm"><legend className="font-semibold text-navy">Capabilities</legend>
        <label className="flex gap-2"><input type="checkbox" name="can_publish" defaultChecked={d?.can_publish} className="accent-teal" /> Can publish approved content</label>
        <label className="flex gap-2"><input type="checkbox" name="can_review" defaultChecked={d?.can_review} className="accent-teal" /> Can review (approve) content</label>
      </fieldset>
      <Field id={`qual-${d?.email ?? "new"}`} label="Verified review qualification" optional className="sm:col-span-2" hint="Required for reviewers: the credential you verified and how (e.g. license number checked on the regulator's lookup, date). Shown publicly next to reviews.">
        {(a) => <Textarea {...a} name="review_qualification" rows={2} defaultValue={d?.review_qualification ?? ""} maxLength={500} />}
      </Field>
    </div>
  );
}

export default async function StaffPage() {
  const ctx = await requireStaffPage("staff.view");
  const { data: staff } = await ctx.supabase.from("staff_members").select("*").order("created_at");
  const manage = ctx.permissions.has("staff.manage");
  return (
    <>
      <AdminTitle title="Staff" intro="Roles live in a protected table — not in user-editable profile data. Review authority requires a verified qualification; the owner role alone does not grant it." />
      <Table caption="Staff members">
        <thead><tr><th className={th}>Name</th><th className={th}>Role</th><th className={th}>Capabilities</th><th className={th}>Status</th><th className={th}>Added</th></tr></thead>
        <tbody>
          {staff?.map((s) => (
            <tr key={s.user_id}>
              <td className={td}><p className="font-semibold">{s.display_name}{s.user_id === ctx.userId && " (you)"}</p><p className="text-muted">{s.email}</p></td>
              <td className={td}><Badge tone="navy" className="capitalize">{s.role}</Badge></td>
              <td className={td}>{s.can_publish && <Badge tone="teal" className="mr-1">publish</Badge>}{s.can_review && <Badge tone="success">review</Badge>}{s.review_qualification && <p className="mt-1 text-xs text-muted">{s.review_qualification}</p>}</td>
              <td className={td}><StatusBadge status={s.active ? "active" : "suspended"} />{s.revoked_at && <p className="text-xs text-muted">revoked {formatDate(s.revoked_at)}</p>}</td>
              <td className={td}>{formatDate(s.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {manage && (
        <>
          <section className="mt-10 max-w-3xl rounded-xl border border-line bg-white p-5">
            <h2 className="text-xl font-semibold">Invite a staff member</h2>
            <p className="mt-1 text-sm text-muted">They receive a single-use link to set a password, then must enroll an authenticator app.</p>
            <ActionForm action={inviteStaff} submitLabel="Send invitation" className="mt-4 space-y-4"><MemberFields /></ActionForm>
          </section>
          <section className="mt-10 space-y-4">
            <h2 className="text-xl font-semibold">Manage existing staff</h2>
            {staff?.map((s) => (
              <details key={s.user_id} className="rounded-xl border border-line bg-white p-4">
                <summary className="cursor-pointer font-semibold">{s.display_name} <span className="font-normal text-muted">— {s.email}</span></summary>
                <div className="mt-4 space-y-6">
                  <ActionForm action={updateStaff} submitLabel="Save changes"><input type="hidden" name="user_id" value={s.user_id} /><MemberFields d={s} /></ActionForm>
                  {s.user_id !== ctx.userId && (
                    <div className="flex flex-wrap gap-4 border-t border-line pt-4">
                      <ActionForm action={setStaffActive} submitLabel={s.active ? "Revoke access" : "Restore access"} variant={s.active ? "danger" : "secondary"} confirm={s.active ? `Revoke ${s.display_name}'s access now?` : undefined} className="space-y-2">
                        <input type="hidden" name="user_id" value={s.user_id} /><input type="hidden" name="active" value={s.active ? "false" : "true"} />
                      </ActionForm>
                      <ActionForm action={resetStaffMfa} submitLabel="Reset authenticator" variant="secondary" confirm="Remove this person's authenticator? Only do this after verifying their identity out of band." className="space-y-2">
                        <input type="hidden" name="user_id" value={s.user_id} />
                      </ActionForm>
                    </div>
                  )}
                </div>
              </details>
            ))}
          </section>
        </>
      )}
    </>
  );
}
