import { getLivePlacement } from "@/modules/advertising/placements";
import { TrackPlacement } from "./track-placement";
import { Badge } from "@/components/ui/badge";

/**
 * Renders approved sponsor creative with an adjacent disclosure label.
 * Creative is plain text + an optional uploaded image — no third-party scripts
 * or tracking pixels. Links route through /go/[id] (server-side redirect to the
 * approved destination) and are marked rel="sponsored".
 * This component is never rendered inside a calculator and receives no
 * calculator state, so sponsorship cannot affect calculation results.
 */
export async function SponsorUnit({ slot, className }: { slot: string; className?: string }) {
  const p = await getLivePlacement(slot);
  if (!p) return null;
  const label = p.labelType === "sponsored_by" ? `Sponsored by ${p.sponsorName}` : "Advertisement";
  return (
    <aside data-sponsor-unit aria-label={label} className={className}>
      <div className="rounded-2xl border-2 border-dashed border-line bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{label}</p>
          {p.labelType === "advertisement" && <span className="text-xs text-muted">· {p.sponsorName}</span>}
          {p.isDemo && <Badge tone="danger">Demo fixture — not a real sponsor</Badge>}
        </div>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
          {p.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.imageUrl} alt={p.imageAlt ?? ""} width={160} height={100} loading="lazy" className="h-24 w-40 shrink-0 rounded-lg object-cover" />
          )}
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold text-navy">{p.headline}</p>
            <p className="mt-1 text-[0.95rem] text-ink">{p.body}</p>
            <a href={`/go/${p.placementId}`} rel="sponsored noopener" className="mt-2 inline-block text-sm font-semibold text-teal-dark underline underline-offset-2">
              Visit {p.sponsorName}
              <span className="sr-only"> (sponsored link, opens advertiser site)</span>
            </a>
          </div>
        </div>
        {p.disclosure && <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">{p.disclosure}</p>}
        <p className="mt-2 text-xs text-muted">
          Sponsors don&apos;t influence our guides or calculator results. <a href="/disclosures" className="underline">Disclosures</a>
        </p>
      </div>
      <TrackPlacement placementId={p.placementId} />
    </aside>
  );
}
