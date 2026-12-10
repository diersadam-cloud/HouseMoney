import { requireContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { loadDashboard } from "@/lib/dashboard/data";
import { Widget } from "@/components/dashboard/widgets";
import { DashboardGrid } from "@/components/dashboard/grid";
import { KioskShell } from "@/components/kiosk/kiosk-shell";
import { fmtTime, localDateKey } from "@/lib/format";
import { activeSeason } from "@/lib/theme/seasons";
import { parseDeviceSettings, parseHouseholdSettings } from "@/lib/settings";
import { IntercomProvider } from "@/components/intercom/intercom-provider";
import { ErrorReporter } from "@/components/shell/error-reporter";
import { loadIntercom } from "@/lib/intercom/directory";

export const metadata = { title: "Display" };

/**
 * Full-screen wall-display view. On a paired device it uses the device's assigned
 * layout and kiosk settings; any signed-in member can also open it as a preview.
 */
export default async function DisplayPage() {
  const ctx = await requireContext({ allowDevice: true });
  const supabase = await createUserClient();
  const device = ctx.deviceId
    ? (await supabase.from("devices").select("id,name,layout_id,settings,allow_profile_switching,max_profile_role,refresh_requested_at").eq("id", ctx.deviceId).maybeSingle()).data
    : null;
  const d = await loadDashboard(ctx, device?.layout_id ?? null);
  // An assigned layout that was deleted falls back to the household default.
  const dash = d.layout || !device?.layout_id ? d : await loadDashboard(ctx, null);
  const rendered = Object.fromEntries(dash.widgets.map((w) => [w.id, <Widget key={w.id} w={w} d={dash} />]));
  const { data: withPin } = ctx.isDevice ? await supabase.rpc("members_with_pin", { p_household_id: ctx.household.id }) : { data: [] };
  const nowIso = new Date().toISOString();
  const todays = dash.occurrences
    .filter((o) => (o.allDay ? o.startDate! <= dash.today && dash.today < o.endDate! : localDateKey(o.start, dash.tz) === dash.today && o.end > nowIso))
    .slice(0, 4);
  const intercom = ctx.can("intercom", "view") ? await loadIntercom(ctx) : null;
  const settings = parseDeviceSettings(device?.settings);
  const { data: framePhotos } = settings.screensaverPhotos && ctx.can("photos", "view")
    ? await supabase.from("photos").select("id,caption").eq("household_id", ctx.household.id).eq("on_frame", true).order("created_at", { ascending: false }).limit(300)
    : { data: [] };
  const shell = (
    <KioskShell
      householdId={ctx.household.id}
      householdName={ctx.household.name}
      tz={dash.tz}
      clock24h={dash.clock24h}
      isDevice={ctx.isDevice}
      deviceName={device?.name ?? null}
      settings={settings}
      framePhotos={framePhotos ?? []}
      refreshRequestedAt={device?.refresh_requested_at ?? null}
      profiles={ctx.isDevice && device?.allow_profile_switching
        ? ctx.members.filter((m) => m.kind === "person" && m.role !== "display").map((m) => ({ id: m.id, name: m.display_name, color: m.color, emoji: m.avatar_emoji, role: m.role, hasPin: (withPin ?? []).includes(m.id) }))
        : []}
      active={ctx.isDevice && ctx.member ? { id: ctx.member.id, name: ctx.member.display_name } : null}
      intercom={intercom ? { rooms: intercom.rooms.filter((r) => r.id !== ctx.deviceId), canSend: ctx.can("intercom", "create"), people: ctx.members.filter((m) => m.kind === "person" && m.role !== "display").map((m) => ({ id: m.id, name: m.display_name })) } : null}
      today={dash.today}
      season={activeSeason(parseHouseholdSettings(ctx.household.settings).appearance.seasonal, dash.today, ctx.household.latitude)}
      birthdaysToday={dash.birthdays.filter((b) => b.daysAway === 0).map((b) => ({ id: b.member.id, name: b.member.display_name, color: b.member.color, emoji: b.member.avatar_emoji, turning: b.turning, pet: b.member.kind === "pet" }))}
      screensaverEvents={todays.map((o) => ({ id: `${o.eventId}:${o.start}`, title: o.title, when: o.allDay ? "All day" : fmtTime(o.start, dash.tz, dash.clock24h), color: o.color }))}
    >
      <ErrorReporter />
      <DashboardGrid layoutId={dash.layout?.id ?? null} widgets={dash.widgets} rendered={rendered} canEdit={false} kiosk />
    </KioskShell>
  );
  return intercom ? (
    <IntercomProvider householdId={ctx.household.id} deviceId={ctx.deviceId} memberId={ctx.member?.id ?? null} directory={intercom.directory} kiosk>{shell}</IntercomProvider>
  ) : shell;
}
