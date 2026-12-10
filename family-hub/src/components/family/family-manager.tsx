"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound, Mail, PawPrint, Pencil, Plus, UserMinus, UserRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { MemberForm } from "@/components/members/member-form";
import { createInvite, removeMember, resetPassword, revokeInvite, setPin } from "@/modules/members/actions";
import { ROLE_LABELS, type Role } from "@/lib/permissions/defaults";
import type { Member } from "@/lib/session";

interface Invite { id: string; role: string; email: string | null; member_id: string | null; expires_at: string; accepted_at: string | null; revoked_at: string | null }

export function FamilyManager({ members, myId, myRole, canCreate, canEdit, canDelete, canManage, withPin, invites }: {
  members: Member[]; myId: string | null; myRole: Role; canCreate: boolean; canEdit: boolean; canDelete: boolean; canManage: boolean; withPin: string[]; invites: Invite[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Member | "person" | "pet" | null>(null);
  const [pinFor, setPinFor] = useState<Member | null>(null);
  const [pwFor, setPwFor] = useState<Member | null>(null);
  const [inviteFor, setInviteFor] = useState<Member | "new" | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  const people = members.filter((m) => m.kind === "person");
  const pets = members.filter((m) => m.kind === "pet");
  const pending = invites.filter((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at) > new Date());

  const card = (m: Member) => {
    const self = m.id === myId;
    const canEditThis = self || canEdit;
    const canPin = m.kind === "person" && (self || (canManage && (m.role !== "owner" || myRole === "owner")));
    return (
      <li key={m.id}>
        <Card className="flex h-full flex-col gap-4 p-5">
          <div className="flex items-center gap-4">
            <MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} size="lg" />
            <div className="min-w-0">
              <p className="truncate font-display text-2xl">{m.display_name}{self && <span className="ml-2 align-middle text-sm font-sans text-muted">(you)</span>}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Badge tone="accent">{m.kind === "pet" ? m.species || "Pet" : ROLE_LABELS[m.role as Role]}</Badge>
                {m.kind === "person" && (m.user_id ? <Badge tone="ok">Has login</Badge> : <Badge>Profile only</Badge>)}
                {withPin.includes(m.id) && <Badge tone="info"><KeyRound className="h-3 w-3" />PIN</Badge>}
              </div>
            </div>
          </div>
          {(m.allergies.length > 0 || m.birthday) && (
            <dl className="space-y-1 text-sm">
              {m.birthday && <div className="flex gap-2"><dt className="text-muted">Birthday</dt><dd>{new Date(`${m.birthday}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}</dd></div>}
              {m.allergies.length > 0 && <div className="flex gap-2"><dt className="text-muted">Allergies</dt><dd className="font-semibold text-danger">{m.allergies.join(", ")}</dd></div>}
            </dl>
          )}
          <div className="mt-auto flex flex-wrap gap-2">
            {canEditThis && <Button variant="secondary" size="sm" aria-label={`Edit ${m.display_name}`} onClick={() => setEditing(m)}><Pencil className="h-4 w-4" />Edit</Button>}
            {canPin && <Button variant="secondary" size="sm" onClick={() => setPinFor(m)}><KeyRound className="h-4 w-4" />{withPin.includes(m.id) ? "Change PIN" : "Set PIN"}</Button>}
            {canManage && m.user_id && (m.role !== "owner" && m.role !== "admin" || myRole === "owner" || m.id === myId) && <Button variant="secondary" size="sm" onClick={() => setPwFor(m)} aria-label={`Reset password for ${m.display_name}`}><KeyRound className="h-4 w-4" />Reset password</Button>}
            {canManage && m.kind === "person" && !m.user_id && m.role !== "child" && <Button variant="secondary" size="sm" onClick={() => setInviteFor(m)}><Mail className="h-4 w-4" />Invite to log in</Button>}
            {canDelete && !self && m.role !== "owner" && (myRole === "owner" || m.role !== "admin") && (
              <Button variant="ghost" size="sm" className="text-danger" onClick={() => { if (confirm(`Remove ${m.display_name} from the household? Their profile is deactivated, not deleted.`)) start(async () => { const r = await removeMember(m.id); setError(r.error); router.refresh(); }); }}>
                <UserMinus className="h-4 w-4" />Remove
              </Button>
            )}
          </div>
        </Card>
      </li>
    );
  };

  return (
    <div className="space-y-8">
      {error && <Alert tone="danger">{error}</Alert>}
      {(canCreate || canManage) && (
        <div className="flex flex-wrap gap-2">
          {canCreate && <Button onClick={() => setEditing("person")}><UserRound className="h-5 w-5" />Add person</Button>}
          {canCreate && <Button variant="secondary" onClick={() => setEditing("pet")}><PawPrint className="h-5 w-5" />Add pet</Button>}
          {canManage && <Button variant="secondary" onClick={() => setInviteFor("new")}><Plus className="h-5 w-5" />Invite an adult</Button>}
        </div>
      )}
      <section>
        <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-muted">People</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{people.map(card)}</ul>
      </section>
      {pets.length > 0 && (
        <section>
          <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-muted">Pets</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{pets.map(card)}</ul>
        </section>
      )}
      {canManage && pending.length > 0 && (
        <section>
          <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wide text-muted">Pending invitations</h2>
          <ul className="space-y-2">
            {pending.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 rounded-2xl bg-card p-4 shadow-card">
                <span>{i.email ?? members.find((m) => m.id === i.member_id)?.display_name ?? "Invitation"} · <span className="text-muted">{ROLE_LABELS[i.role as Role]} · expires {new Date(i.expires_at).toLocaleDateString()}</span></span>
                <Button variant="ghost" size="sm" onClick={() => start(async () => { await revokeInvite(i.id); router.refresh(); })}>Revoke</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && (
          <DialogContent title={typeof editing === "string" ? (editing === "pet" ? "Add a pet" : "Add a person") : `Edit ${editing.display_name}`} wide>
            <MemberForm member={typeof editing === "string" ? undefined : editing} kind={typeof editing === "string" ? editing : undefined} canSetRole={canEdit && (typeof editing === "string" || editing.id !== myId)} onDone={() => { setEditing(null); router.refresh(); }} />
          </DialogContent>
        )}
      </Dialog>
      <PasswordDialog member={pwFor} onClose={() => setPwFor(null)} />
      <PinDialog member={pinFor} hasPin={pinFor ? withPin.includes(pinFor.id) : false} onClose={() => { setPinFor(null); router.refresh(); }} />
      <InviteDialog target={inviteFor} isOwner={myRole === "owner"} onClose={() => { setInviteFor(null); router.refresh(); }} />
    </div>
  );
}

function PasswordDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <Dialog open={member !== null} onOpenChange={(o) => { if (!o) { setPw(""); setDone(false); setError(undefined); onClose(); } }}>
      {member && (
        <DialogContent title={`New password for ${member.display_name}`} description="Family Hub can't email reset links (there's no internet), so set a temporary password here and tell them in person. They can keep using it or ask you to change it again.">
          {done ? <Alert tone="ok">Password changed. Tell {member.display_name} the new password in person.</Alert> : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await resetPassword(member.id, pw); if (r.error) setError(r.error); else setDone(true); }); }}>
              {error && <Alert tone="danger">{error}</Alert>}
              <Field id="new-password" label="New password" hint="At least 10 characters">{(a) => <Input {...a} value={pw} onChange={(e) => setPw(e.target.value)} type="text" autoComplete="off" minLength={10} maxLength={72} required />}</Field>
              <Button type="submit" disabled={pending || pw.length < 10}>Set password</Button>
            </form>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function PinDialog({ member, hasPin, onClose }: { member: Member | null; hasPin: boolean; onClose: () => void }) {
  const [pin, setPinValue] = useState("");
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={member !== null} onOpenChange={(o) => { if (!o) { setPinValue(""); setDone(false); setError(undefined); onClose(); } }}>
      {member && (
        <DialogContent title={`PIN for ${member.display_name}`} description="Used to switch to this profile on shared displays. Adults need a PIN to use their profile on a shared screen.">
          {done ? <Alert tone="ok">PIN saved.</Alert> : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await setPin(member.id, pin); if (r.error) setError(r.error); else setDone(true); }); }}>
              {error && <Alert tone="danger">{error}</Alert>}
              <Field id="pin" label="New PIN" hint="4 to 8 digits">{(a) => <Input {...a} value={pin} onChange={(e) => setPinValue(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" autoComplete="off" type="password" className="text-center text-2xl tracking-[0.5em]" />}</Field>
              <div className="flex justify-between gap-2">
                {hasPin ? <Button variant="ghost" className="text-danger" onClick={() => start(async () => { const r = await setPin(member.id, null); if (r.error) setError(r.error); else setDone(true); })}>Remove PIN</Button> : <span />}
                <Button type="submit" disabled={pending || pin.length < 4}>Save PIN</Button>
              </div>
            </form>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function InviteDialog({ target, isOwner, onClose }: { target: Member | "new" | null; isOwner: boolean; onClose: () => void }) {
  const [role, setRole] = useState<"admin" | "adult" | "teen" | "guest">("adult");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ url?: string; error?: string; expiresAt?: string }>({});
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const close = () => { setResult({}); setEmail(""); setCopied(false); onClose(); };
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && close()}>
      {target !== null && (
        <DialogContent title={target === "new" ? "Invite an adult" : `Give ${target.display_name} a login`} description="Creates a single-use link valid for 7 days. Share it privately — anyone with the link can join with the chosen role.">
          {result.url ? (
            <div className="space-y-4">
              <Alert tone="ok" title="Invitation created">Email delivery isn&apos;t configured, so copy this link and send it yourself. It is shown only once.</Alert>
              <div className="flex gap-2"><Input readOnly value={result.url} onFocus={(e) => e.target.select()} aria-label="Invitation link" /><Button variant="secondary" onClick={() => { navigator.clipboard.writeText(result.url!); setCopied(true); }}><Copy className="h-4 w-4" />{copied ? "Copied" : "Copy"}</Button></div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => setResult(await createInvite(role, target === "new" ? null : target.id, email || null))); }}>
              {result.error && <Alert tone="danger">{result.error}</Alert>}
              <Field id="inv-role" label="Role">{(a) => (
                <Select {...a} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                  <option value="adult">Adult</option><option value="teen">Teen</option><option value="guest">Guest</option>
                  {isOwner && <option value="admin">Administrator</option>}
                </Select>
              )}</Field>
              <Field id="inv-email" label="Their email" optional hint="For your records only">{(a) => <Input {...a} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
              <div className="flex justify-end"><Button type="submit" disabled={pending}>Create link</Button></div>
            </form>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
