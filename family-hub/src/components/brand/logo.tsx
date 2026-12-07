import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("h-9 w-9", className)}>
      <rect width="40" height="40" rx="12" fill="var(--accent)" />
      <path d="M11 20.5 20 13l9 7.5V29a1 1 0 0 1-1 1h-5v-6h-6v6h-5a1 1 0 0 1-1-1z" fill="var(--accent-ink)" />
      <circle cx="20" cy="21" r="1.8" fill="var(--accent)" />
    </svg>
  );
}
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display text-xl font-semibold tracking-tight">Family Hub</span>
    </span>
  );
}
