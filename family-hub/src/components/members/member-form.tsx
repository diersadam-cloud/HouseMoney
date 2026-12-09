"use client";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { saveMember } from "@/modules/members/actions";
import { MEMBER_COLORS, cn } from "@/lib/utils";
import type { Member } from "@/lib/session";

export function MemberForm({ member, kind = "person", canSetRole = true, onDone, compact }: { member?: Member; kind?: "person" | "pet"; canSetRole?: boolean; onDone?: () => void; compact?: boolean }) {
  const [state, action, pending] = useActionState(saveMember, null);
  const k = member?.kind ?? kind;
  const [color, setColor] = useState(() => member?.color ?? MEMBER_COLORS[Math.floor(Math.random() * MEMBER_COLORS.length)]!);
  const [name, setName] = useState(member?.display_name ?? "");
  const [emoji, setEmoji] = useState(member?.avatar_emoji ?? "");
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  const isOwner = member?.role === "owner";
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={member?.id ?? ""} />
      <input type="hidden" name="kind" value={k} />
      <input type="hidden" name="color" value={color} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <div className="flex items-center gap-4">
        <MemberAvatar name={name || "?"} color={color} emoji={emoji} size="lg" />
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
          {MEMBER_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={`Color ${c}`} onClick={() => setColor(c)}
              className={cn("h-9 w-9 rounded-full border-2 transition", c === color ? "border-ink scale-110" : "border-transparent")} style={{ backgroundColor: c }} />
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="displayName" label="Name" error={state?.fieldErrors?.displayName}>
          {(a) => <Input {...a} name="displayName" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}
        </Field>
        <Field id="avatarEmoji" label="Emoji" optional hint="Shown instead of initials">
          {(a) => <Input {...a} name="avatarEmoji" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={16} />}
        </Field>
        {k === "person" ? (
          canSetRole && !isOwner ? (
            <Field id="role" label="Role" hint="Adults with a login are invited from the Family page.">
              {(a) => (
                <Select {...a} name="role" defaultValue={member?.role ?? "child"}>
                  <option value="child">Child</option>
                  <option value="teen">Teen</option>
                  <option value="adult">Adult</option>
                  <option value="guest">Guest</option>
                  {member?.role === "admin" && <option value="admin">Administrator</option>}
                </Select>
              )}
            </Field>
          ) : (
            <input type="hidden" name="role" value={member?.role === "owner" ? "adult" : member?.role ?? "child"} />
          )
        ) : (
          <Field id="species" label="Species" optional>
            {(a) => <Input {...a} name="species" defaultValue={member?.species ?? ""} placeholder="Dog, cat…" />}
          </Field>
        )}
        <Field id="birthday" label="Birthday" optional error={state?.fieldErrors?.birthday}>
          {(a) => <Input {...a} type="date" name="birthday" defaultValue={member?.birthday ?? ""} />}
        </Field>
      </div>
      {!compact && k === "person" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="allergies" label="Food allergies" optional hint="Comma separated">
            {(a) => <Input {...a} name="allergies" defaultValue={member?.allergies.join(", ")} />}
          </Field>
          <Field id="dietaryPreferences" label="Dietary preferences" optional hint="Comma separated">
            {(a) => <Input {...a} name="dietaryPreferences" defaultValue={member?.dietary_preferences.join(", ")} />}
          </Field>
          <Field id="interests" label="Interests" optional hint="Comma separated" className="sm:col-span-2">
            {(a) => <Input {...a} name="interests" defaultValue={member?.interests.join(", ")} />}
          </Field>
        </div>
      )}
      {!compact && (<>
        {k !== "pet" && canSetRole && (
          <Field id="simpleView" label="Simple kids' view" hint="Big picture buttons with just their own chores, routines and rewards. Automatic turns it on for children.">
            {(a) => <Select {...a} name="simpleView" defaultValue={member?.simple_view == null ? "auto" : member.simple_view ? "on" : "off"}><option value="auto">Automatic</option><option value="on">On</option><option value="off">Off</option></Select>}
          </Field>
        )}
        <Field id="notes" label="Notes" optional>
          {(a) => <Textarea {...a} name="notes" rows={2} defaultValue={member?.notes ?? ""} />}
        </Field>
      </>)}
      <div className="flex justify-end gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : member ? "Save" : k === "pet" ? "Add pet" : "Add person"}</Button>
      </div>
    </form>
  );
}
