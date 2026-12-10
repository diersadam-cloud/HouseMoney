import { requireContext } from "@/lib/session";
import { SettingsNav } from "@/components/settings/settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const items = [
    { href: "/settings", label: "Overview", show: true },
    { href: "/settings/notifications", label: "Notifications", show: !ctx.isDevice && Boolean(ctx.member?.user_id) },
    { href: "/settings/guests", label: "Guests & babysitters", show: ctx.can("home", "edit") && !ctx.isDevice },
    { href: "/settings/household", label: "Household & look", show: ctx.can("settings", "manage") },
    { href: "/settings/calendars", label: "Calendars", show: ctx.can("calendar", "view") },
    { href: "/settings/dashboards", label: "Dashboards", show: ctx.can("dashboard", "manage") },
    { href: "/settings/system", label: "System & server", show: ctx.can("settings", "manage") && !ctx.isDevice },
    { href: "/settings/devices", label: "Device management", show: ctx.can("devices", "manage") },
    { href: "/settings/permissions", label: "Permissions", show: ctx.can("settings", "manage") },
    { href: "/settings/integrations", label: "Integrations & health", show: ctx.can("integrations", "view") },
    { href: "/settings/jobs", label: "Background jobs", show: ctx.can("settings", "manage") },
    { href: "/settings/audit", label: "Audit log", show: ctx.can("audit", "view") },
  ].filter((i) => i.show);
  return (
    <div className="flex flex-col gap-6 xl:flex-row">
      <SettingsNav items={items} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
