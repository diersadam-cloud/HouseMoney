"use client";
import { useEffect, useMemo, useState } from "react";

/**
 * Photo-frame screensaver: shuffled family photos with a slow cross-fade, a small clock, and captions.
 * Photos that fail to load (e.g. while offline) are skipped; if none load, `onEmpty` falls back to the clock.
 */
/** Deterministic shuffle (so render stays pure): each display and day gets its own order. */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rand = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

export function PhotoFrame({ photos, seconds, time, date, seed, onEmpty }: { photos: { id: string; caption: string | null }[]; seconds: number; time: string; date: string; seed: string; onEmpty: () => void }) {
  const order = useMemo(() => seededShuffle(photos, seed), [photos, seed]);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const usable = order.filter((p) => !failed.has(p.id));
  const current = usable.length ? usable[index % usable.length]! : null;
  const next = usable.length > 1 ? usable[(index + 1) % usable.length]! : null;

  useEffect(() => { if (order.length && usable.length === 0) onEmpty(); }, [order.length, usable.length, onEmpty]);
  useEffect(() => {
    if (usable.length < 2) return;
    const t = setInterval(() => setIndex((i) => i + 1), seconds * 1000);
    return () => clearInterval(t);
  }, [seconds, usable.length]);

  if (!current) return null;
  return (
    <div className="absolute inset-0 bg-black" data-testid="photo-frame">
      {/* eslint-disable-next-line @next/next/no-img-element -- private, permission-checked route */}
      <img key={current.id} src={`/api/photos/${current.id}`} alt={current.caption ?? "Family photo"} data-photo-id={current.id}
        onError={() => setFailed((f) => new Set(f).add(current.id))}
        className="fh-fade-in absolute inset-0 h-full w-full object-contain" />
      {/* Preload the next photo so the change is instant. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {next && <img src={`/api/photos/${next.id}`} alt="" aria-hidden className="hidden" onError={() => setFailed((f) => new Set(f).add(next.id))} />}
      <div className="absolute bottom-6 left-8 text-left text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
        <p className="font-display text-6xl tabular-nums">{time}</p>
        <p className="text-xl opacity-90">{date}</p>
      </div>
      {current.caption && <p className="absolute bottom-8 right-8 max-w-[45%] text-right text-2xl text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">{current.caption}</p>}
    </div>
  );
}
