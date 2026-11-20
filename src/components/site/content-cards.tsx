import Link from "next/link";
import { PlayCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export function GuideCard({ slug, title, summary, topicName, isDemo, date }: { slug: string; title: string; summary: string; topicName?: string; isDemo?: boolean; date?: string }) {
  return (
    <article className="group relative flex h-full flex-col rounded-2xl border border-line bg-white p-5 shadow-card transition hover:border-teal">
      <div className="flex flex-wrap gap-2">
        {topicName && <Badge tone="teal">{topicName}</Badge>}
        {isDemo && <Badge tone="danger">Demo fixture</Badge>}
      </div>
      <h3 className="mt-3 text-xl font-semibold leading-snug">
        <Link href={`/learn/${slug}`} className="after:absolute after:inset-0 after:content-['']">
          {title}
        </Link>
      </h3>
      <p className="mt-2 flex-1 text-[0.95rem] leading-relaxed text-muted">{summary}</p>
      {date && <p className="mt-4 text-xs text-muted">Updated {formatDate(date)}</p>}
    </article>
  );
}

export function VideoCard({ slug, title, summary, isDemo, sponsored }: { slug: string; title: string; summary: string; isDemo?: boolean; sponsored?: boolean }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card transition hover:border-teal">
      <div aria-hidden className="relative flex aspect-video items-center justify-center bg-navy">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(8,127,140,0.55),transparent_60%)]" />
        <PlayCircle className="relative size-14 text-amber" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap gap-2">
          {sponsored && <Badge tone="amber">Includes sponsorship</Badge>}
          {isDemo && <Badge tone="danger">Demo fixture</Badge>}
        </div>
        <h3 className="mt-2 text-lg font-semibold leading-snug">
          <Link href={`/videos/${slug}`} className="after:absolute after:inset-0 after:content-['']">
            {title}
          </Link>
        </h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{summary}</p>
      </div>
    </article>
  );
}
