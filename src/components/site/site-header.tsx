import Link from "next/link";
import { Wordmark } from "./logo";
import { MobileNav } from "./mobile-nav";

export const NAV = [
  { href: "/start-here", label: "Start here" },
  { href: "/tools", label: "Tools" },
  { href: "/learn", label: "Guides" },
  { href: "/videos", label: "Videos" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  return (
    <header data-site-header className="sticky top-0 z-40 border-b border-line/70 bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/80">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="House Money home" className="rounded-md">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="rounded-lg px-3 py-2 text-[0.95rem] font-medium text-navy hover:bg-navy/5">
                  {n.label}
                </Link>
              </li>
            ))}
            <li className="ml-2">
              <Link href="/tools/affordability" className="inline-flex h-10 items-center rounded-lg bg-teal px-4 text-sm font-semibold text-white hover:bg-teal-dark">
                Find your budget
              </Link>
            </li>
          </ul>
        </nav>
        <MobileNav items={NAV} />
      </div>
    </header>
  );
}
