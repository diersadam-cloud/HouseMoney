"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

export function MobileNav({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const pathname = usePathname();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-11 items-center justify-center rounded-lg text-navy hover:bg-navy/5"
      >
        {open ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}
        <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
      </button>
      <nav id={id} aria-label="Mobile" hidden={!open} className="absolute inset-x-0 top-16 border-b border-line bg-paper px-4 pb-5 pt-2 shadow-card">
        <ul className="space-y-1">
          {items.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="block rounded-lg px-3 py-3 text-base font-medium text-navy hover:bg-navy/5">
                {n.label}
              </Link>
            </li>
          ))}
          <li className="pt-2">
            <Link href="/tools/affordability" className="flex h-12 items-center justify-center rounded-lg bg-teal font-semibold text-white">
              Find your homebuying budget
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
