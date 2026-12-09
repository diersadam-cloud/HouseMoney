"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, Settings, Users, Bell, Radio, ListChecks, Menu, Sparkles, UtensilsCrossed, Wrench, Lightbulb, Images, Bot } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/home", label: "Home", icon: House, key: "home" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, key: "calendar" },
  { href: "/chores", label: "Chores", icon: Sparkles, key: "chores" },
  { href: "/lists", label: "Lists", icon: ListChecks, key: "lists" },
  { href: "/meals", label: "Meals", icon: UtensilsCrossed, key: "meals" },
  { href: "/house", label: "House care", icon: Wrench, key: "house" },
  { href: "/assistant", label: "Assistant", icon: Bot, key: "assistant" },
  { href: "/photos", label: "Photos", icon: Images, key: "photos" },
  { href: "/smart-home", label: "Smart home", icon: Lightbulb, key: "smarthome" },
  { href: "/intercom", label: "Intercom", icon: Radio, key: "intercom" },
  { href: "/family", label: "Family", icon: Users, key: "family" },
  { href: "/notifications", label: "Reminders", icon: Bell, key: "notifications" },
  { href: "/settings", label: "Settings", icon: Settings, key: "settings" },
] as const;

// Phone bottom bar: the first four allowed of these, then "More".
const BOTTOM = ["home", "calendar", "lists", "intercom", "notifications"];

export function Nav({ allowed, unread, variant }: { allowed: string[]; unread: number; variant: "side" | "bottom" }) {
  const path = usePathname();
  const all = ITEMS.filter((i) => allowed.includes(i.key));
  const items = variant === "side" ? all
    : [...BOTTOM.flatMap((k) => all.filter((i) => i.key === k)).slice(0, 4), { href: "/more", label: "More", icon: Menu, key: "more" } as const];
  if (variant === "side") return (
      <nav aria-label="Main" className="hidden lg:block">
        <ul className="space-y-1">
          {items.map((i) => {
            const active = path === i.href || path.startsWith(`${i.href}/`);
            return (
              <li key={i.href}>
                <Link href={i.href} aria-current={active ? "page" : undefined}
                  className={cn("flex h-13 items-center gap-3 rounded-2xl px-4 text-[1.02rem] font-semibold transition", active ? "bg-accent text-accent-ink shadow-sm" : "text-ink/80 hover:bg-ink/5")}>
                  <i.icon className="h-5 w-5" />{i.label}
                  {i.key === "notifications" && unread > 0 && <span className="ml-auto rounded-full bg-warm px-2 text-xs text-white">{unread}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
  );
  return (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-elevated/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="mx-auto flex max-w-lg justify-around">
          {items.map((i) => {
            const active = path === i.href || path.startsWith(`${i.href}/`);
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} aria-current={active ? "page" : undefined} className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold", active ? "text-accent" : "text-muted")}>
                  <i.icon className="h-6 w-6" />{i.label}
                  {(i.key === "notifications" || (i.key === "more" && !items.some((x) => x.key === "notifications"))) && unread > 0 && <span className="absolute right-[28%] top-2 h-2.5 w-2.5 rounded-full bg-warm" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
  );
}

/** Full menu as large tiles (the phone "More" page). */
export function NavTiles({ allowed }: { allowed: string[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {ITEMS.filter((i) => allowed.includes(i.key)).map((i) => (
        <li key={i.href}>
          <Link href={i.href} className="flex h-24 flex-col items-center justify-center gap-2 rounded-3xl bg-card font-semibold shadow-card hover:bg-elevated">
            <i.icon className="h-7 w-7 text-accent" />{i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
