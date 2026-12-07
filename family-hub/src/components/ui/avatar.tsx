import { cn, onColor } from "@/lib/utils";

export function MemberAvatar({ name, color, emoji, size = "md", className, ring }: { name: string; color: string; emoji?: string | null; size?: "sm" | "md" | "lg" | "xl"; className?: string; ring?: boolean }) {
  const s = { sm: "h-8 w-8 text-sm", md: "h-11 w-11 text-base", lg: "h-16 w-16 text-2xl", xl: "h-24 w-24 text-4xl" }[size];
  const initials = name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", s, ring && "ring-4 ring-card", className)}
      style={{ backgroundColor: color, color: onColor(color) }}
    >
      {emoji || initials}
    </span>
  );
}
