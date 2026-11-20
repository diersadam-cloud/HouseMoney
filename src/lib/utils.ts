import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatUsd(n: number, cents = true) {
  return (cents ? usd2 : usd0).format(n);
}

export function formatPct(n: number, digits = 2) {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: digits })}%`;
}

/** ISO date (YYYY-MM-DD) `days` from now. Kept outside components (impure). */
export function isoDateFromNow(days: number) {
  return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
}

export function formatDate(d: string | Date | null | undefined) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d) : d;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
