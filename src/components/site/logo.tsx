import { cn } from "@/lib/utils";

/** Original House Money mark: a house whose doorway is a rising bar — "your money, your house." */
export function HouseMark({ className, title, tone = "dark" }: { className?: string; title?: string; tone?: "dark" | "light" }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M20 4 4 17.2V36h32V17.2L20 4Z" fill={tone === "dark" ? "#142638" : "#F8F5EF"} />
      <path d="M20 9.3 8.5 18.9V32h23V18.9L20 9.3Z" fill="#087F8C" />
      <rect x="13.5" y="22" width="4.5" height="10" rx="1" fill="#F8F5EF" />
      <rect x="22" y="17.5" width="4.5" height="14.5" rx="1" fill="#F3B54A" />
    </svg>
  );
}

export function Wordmark({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <HouseMark className="size-8 shrink-0" tone={tone} />
      <span
        className={cn(
          "font-display text-[1.35rem] font-semibold leading-none tracking-tight",
          tone === "dark" ? "text-navy" : "text-paper",
        )}
      >
        House<span className={tone === "dark" ? "text-teal-dark" : "text-amber"}>&nbsp;Money</span>
      </span>
    </span>
  );
}
