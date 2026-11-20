import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { PageHeader, Container } from "@/components/site/page-header";
import { GuideCard, VideoCard } from "@/components/site/content-cards";
import { Alert } from "@/components/ui/alert";
import { getTopics, searchPublished, type SearchRow } from "@/modules/content/public";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Mortgage guides",
  description: "Plain-English guides to mortgage payments, budgeting, down payments, closing costs, escrow, and comparing loan offers.",
  alternates: { canonical: "/learn" },
};

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ q?: string; topic?: string }> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 200).trim() : "";
  const topics = await getTopics();
  const topic = typeof sp.topic === "string" && topics.some((t) => t.slug === sp.topic) ? sp.topic : "";
  let results: SearchRow[] = [];
  let failed = false;
  try {
    results = await searchPublished({ q, topic });
  } catch {
    failed = true;
  }
  const topicName = Object.fromEntries(topics.map((t) => [t.slug, t.name]));
  const filtered = Boolean(q || topic);

  return (
    <>
      <PageHeader eyebrow="Guides" title="The mortgage library" intro="Search plain-English guides and episode transcripts. Everything here has been through editorial review before publication." />
      <Container className="pb-16">
        <form role="search" action="/learn" method="get" className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="q" className="sr-only">Search guides and videos</label>
          <div className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
            <input id="q" name="q" type="search" defaultValue={q} maxLength={200} placeholder="Try “escrow”, “PMI”, or “closing costs”" className="block h-12 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-base focus-visible:border-teal" />
          </div>
          {topic && <input type="hidden" name="topic" value={topic} />}
          <button type="submit" className="h-12 rounded-xl bg-navy px-6 font-semibold text-paper hover:bg-navy-700">Search</button>
        </form>

        <nav aria-label="Filter by topic" className="mt-5">
          <ul className="flex flex-wrap gap-2">
            <li>
              <TopicChip href={q ? `/learn?q=${encodeURIComponent(q)}` : "/learn"} active={!topic}>All topics</TopicChip>
            </li>
            {topics.map((t) => (
              <li key={t.slug}>
                <TopicChip href={`/learn?topic=${t.slug}${q ? `&q=${encodeURIComponent(q)}` : ""}`} active={topic === t.slug}>{t.name}</TopicChip>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-8" aria-live="polite">
          {failed ? (
            <Alert tone="error" title="Search is temporarily unavailable" role="alert">
              We couldn&apos;t load the library just now. Please try again in a moment, or use the <Link href="/tools" className="underline">calculators</Link>, which keep working even when the library is unavailable.
            </Alert>
          ) : results.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-white p-8">
              <p className="font-display text-xl font-semibold text-navy">{filtered ? "No matches" : "Our first guides are in editorial review"}</p>
              <p className="mt-2 text-muted">
                {filtered ? (
                  <>Nothing published matches {q ? <>“{q}”</> : "that topic"} yet. Try a broader word, or <Link href="/learn" className="font-semibold text-teal-dark underline">clear the filters</Link>.</>
                ) : (
                  <>Guides appear here once they pass review against primary sources. The <Link href="/tools" className="font-semibold text-teal-dark underline">calculators</Link> are ready now.</>
                )}
              </p>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted">{results.length} {results.length === 1 ? "result" : "results"}{q && <> for “{q}”</>}{topic && <> in {topicName[topic]}</>}</p>
              <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {results.map((r) => (
                  <li key={`${r.kind}-${r.slug}`}>
                    {r.kind === "video" ? (
                      <VideoCard slug={r.slug} title={r.title} summary={r.summary} />
                    ) : (
                      <GuideCard slug={r.slug} title={r.title} summary={r.summary} topicName={topicName[r.topic]} date={r.published_at} />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Container>
    </>
  );
}

function TopicChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium", active ? "border-navy bg-navy text-paper" : "border-line bg-white text-navy hover:border-navy")}>
      {children}
    </Link>
  );
}
