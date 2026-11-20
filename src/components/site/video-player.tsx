"use client";
import { useState } from "react";
import { Play } from "lucide-react";
import { formatTimestamp, type Chapter } from "@/modules/content/video";

/**
 * Click-to-load YouTube player. Before activation it renders a local
 * placeholder only — no request reaches YouTube (no thumbnails, no cookies).
 * After the visitor clicks, it loads the youtube-nocookie.com embed.
 */
export function VideoPlayer({ youtubeId, title, chapters }: { youtubeId: string; title: string; chapters: Chapter[] }) {
  const [start, setStart] = useState<number | null>(null);
  const active = start !== null;
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?autoplay=1&rel=0&modestbranding=1${start ? `&start=${start}` : ""}`;
  return (
    <div className="space-y-5">
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-navy shadow-card">
        {active ? (
          <iframe
            key={start}
            src={src}
            title={`${title} (YouTube video)`}
            className="absolute inset-0 size-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" onClick={() => setStart(0)} className="group absolute inset-0 flex flex-col items-center justify-center gap-3 text-paper">
            <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(8,127,140,0.6),transparent_60%)]" />
            <span className="relative inline-flex size-20 items-center justify-center rounded-full bg-amber text-navy transition group-hover:scale-105">
              <Play aria-hidden className="ml-1 size-9" />
            </span>
            <span className="relative text-lg font-semibold">Play episode</span>
            <span className="relative max-w-sm px-6 text-center text-xs text-paper/80">Loads the YouTube player (privacy-enhanced mode). YouTube&apos;s own privacy policy applies once it loads.</span>
          </button>
        )}
      </div>
      {chapters.length > 0 && (
        <nav aria-label="Chapters">
          <h2 className="text-lg font-semibold">Chapters</h2>
          <ol className="mt-3 grid gap-1 sm:grid-cols-2">
            {chapters.map((c) => (
              <li key={c.seconds}>
                <button type="button" onClick={() => setStart(c.seconds)} className="flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white">
                  <span className="num w-14 shrink-0 font-mono text-sm text-teal-dark">{formatTimestamp(c.seconds)}</span>
                  <span className="text-[0.95rem] text-ink">{c.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  );
}
