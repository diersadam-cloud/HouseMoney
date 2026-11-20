import { BadgeCheck, CircleAlert } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { Published } from "@/modules/content/public";

export function ArticleMeta({ item }: { item: Published }) {
  return (
    <div className="mt-6 flex flex-col gap-3 rounded-xl border border-line bg-white p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-ink">
          By <span className="font-semibold text-navy">{item.author_name}</span>
        </p>
        <p className="text-muted">
          Published {formatDate(item.first_published_at)}
          {item.published_at !== item.first_published_at && <> · Updated {formatDate(item.published_at)}</>}
        </p>
      </div>
      {item.reviewer_name && item.reviewed_at ? (
        <div className="flex items-start gap-2 sm:max-w-[55%]">
          <BadgeCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
          <p>
            Reviewed {formatDate(item.reviewed_at)} by <span className="font-semibold text-navy">{item.reviewer_name}</span>
            {item.reviewer_qualification && <span className="block text-muted">{item.reviewer_qualification}</span>}
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-2">
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
          <p className="text-muted">Editorial review record unavailable.</p>
        </div>
      )}
    </div>
  );
}

export function Sources({ sources }: { sources: unknown }) {
  const list = Array.isArray(sources) ? (sources as { title: string; publisher?: string | null; url: string; accessed_on?: string | null }[]) : [];
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="sources" className="mt-12 border-t border-line pt-8">
      <h2 id="sources" className="text-xl font-semibold">Sources</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-[0.95rem]">
        {list.map((s) => (
          <li key={s.url}>
            <a href={s.url} rel="noopener noreferrer" className="text-teal-dark underline underline-offset-2">{s.title}</a>
            {s.publisher && <span className="text-muted"> — {s.publisher}</span>}
            {s.accessed_on && <span className="text-muted"> (accessed {formatDate(s.accessed_on)})</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Corrections({ corrections }: { corrections: unknown }) {
  const list = Array.isArray(corrections) ? (corrections as { date: string; note: string }[]) : [];
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="corrections" className="mt-10 rounded-xl border border-amber bg-amber-100/60 p-5">
      <h2 id="corrections" className="text-lg font-semibold">Corrections</h2>
      <ul className="mt-2 space-y-1.5 text-[0.95rem]">
        {list.map((c, i) => (
          <li key={i}>
            <span className="font-semibold">{formatDate(c.date)}:</span> {c.note}
          </li>
        ))}
      </ul>
    </section>
  );
}
