"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Settings" className="xl:w-56 xl:shrink-0">
      <ul className="flex gap-2 overflow-x-auto pb-1 no-scrollbar xl:flex-col xl:gap-1">
        {items.map((i) => {
          const active = i.href === "/settings" ? path === i.href : path.startsWith(i.href);
          return (
            <li key={i.href} className="shrink-0">
              <Link href={i.href} aria-current={active ? "page" : undefined} className={cn("flex h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold xl:rounded-xl", active ? "bg-ink text-bg" : "bg-card text-ink/80 hover:bg-ink/5 xl:bg-transparent")}>{i.label}</Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
