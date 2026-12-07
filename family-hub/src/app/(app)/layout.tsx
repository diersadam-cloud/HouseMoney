import Link from "next/link";
import { LogOut, Monitor } from "lucide-react";
import { requireContext } from "@/lib/session";
import { Nav } from "@/components/shell/nav";
import { Wordmark } from "@/components/brand/logo";
import { MemberAvatar } from "@/components/ui/avatar";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { ProfileSessionKeeper } from "@/components/kiosk/profile-session-keeper";
import { ROLE_LABELS } from "@/lib/permissions/defaults";
import { createUserClient } from "@/lib/supabase/server";
import { IntercomProvider } from "@/components/intercom/intercom-provider";
import { loadIntercom } from "@/lib/intercom/directory";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const allowed = ["home"];
  if (ctx.can("calendar", "view")) allowed.push("calendar");
  if (ctx.can("intercom", "view")) allowed.push("intercom");
  if (ctx.can("members", "view")) allowed.push("family");
  if (ctx.can("notifications", "view")) allowed.push("notifications");
  if (!ctx.isDevice || ctx.member) allowed.push("settings");
  const supabase = await createUserClient();
  const { count } = ctx.can("notifications", "view")
    ? await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("household_id", ctx.household.id).is("read_at", null)
    : { count: 0 };
  const me = ctx.member;
  const intercom = ctx.can("intercom", "view") ? await loadIntercom(ctx) : null;
  const page = (
    <div className="mx-auto flex min-h-dvh max-w-[1800px] gap-6 px-4 pb-24 pt-4 sm:px-6 lg:pb-6">
      <aside className="sticky top-4 hidden h-[calc(100dvh-2rem)] w-64 shrink-0 flex-col lg:flex">
        <Link href="/home" className="mb-8 px-2 pt-2"><Wordmark /></Link>
        <Nav variant="side" allowed={allowed} unread={count ?? 0} />
        <div className="mt-auto space-y-2">
          {ctx.isDevice && (
            <Link href="/display" className="flex h-12 items-center gap-3 rounded-2xl px-4 font-semibold text-ink/80 hover:bg-ink/5"><Monitor className="h-5 w-5" />Back to display</Link>
          )}
          {me && (
            <div className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
              <MemberAvatar name={me.display_name} color={me.color} emoji={me.avatar_emoji} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{me.display_name}</p>
                <p className="text-xs text-muted">{ROLE_LABELS[ctx.role]} · {ctx.household.name}</p>
              </div>
              {!ctx.isDevice && (
                <form action="/auth/signout" method="post">
                  <button className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink/5" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
                </form>
              )}
            </div>
          )}
        </div>
      </aside>
      <main id="main" className="min-w-0 flex-1">{children}</main>
      <Nav variant="bottom" allowed={allowed} unread={count ?? 0} />
      <LiveRefresh householdId={ctx.household.id} />
      {ctx.isDevice && ctx.member && <ProfileSessionKeeper />}
    </div>
  );
  return intercom ? (
    <IntercomProvider householdId={ctx.household.id} deviceId={ctx.deviceId} memberId={me?.id ?? null} directory={intercom.directory} kiosk={false}>{page}</IntercomProvider>
  ) : page;
}
