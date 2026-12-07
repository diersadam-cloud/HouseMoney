"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, Settings, Users, Bell, Radio } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/home", label: "Home", icon: House, key: "home" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, key: "calendar" },
  { href: "/intercom", label: "Intercom", icon: Radio, key: "intercom" },
  { href: "/family", label: "Family", icon: Users, key: "family" },
  { href: "/notifications", label: "Reminders", icon: Bell, key: "notifications" },
  { href: "/settings", label: "Settings", icon: Settings, key: "settings" },
] as const;

export function Nav({ allowed, unread, variant }: { allowed: string[]; unread: number; variant: "side" | "bottom" }) {
  const path = usePathname();
  const items = ITEMS.filter((i) => allowed.includes(i.key));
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
                  {i.key === "notifications" && unread > 0 && <span className="absolute right-[28%] top-2 h-2.5 w-2.5 rounded-full bg-warm" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
  );
}
