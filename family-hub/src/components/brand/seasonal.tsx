import { SEASON_DECOR, type Season } from "@/lib/theme/seasons";
import { cn } from "@/lib/utils";

/** Decorative only (hidden from screen readers). */
export function SeasonalDecor({ season, large }: { season: Season | null; large?: boolean }) {
  if (!season) return null;
  const d = SEASON_DECOR[season];
  return (
    <span aria-hidden data-testid={`season-${season}`} title={d.label} className={cn("inline-flex select-none gap-1 opacity-80", large ? "text-2xl" : "text-lg")}>
      {d.glyphs.map((g, i) => <span key={i} className="fh-sway" style={{ animationDelay: `${i * 0.4}s` }}>{g}</span>)}
    </span>
  );
}
