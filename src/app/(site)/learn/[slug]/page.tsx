import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Calculator } from "lucide-react";
import { Container } from "@/components/site/page-header";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { ArticleMeta, Corrections, Sources } from "@/components/site/article-meta";
import { GuideCard } from "@/components/site/content-cards";
import { NewsletterSignup } from "@/components/forms/newsletter-signup";
import { SponsorUnit } from "@/components/advertising/sponsor-unit";
import { TrackView } from "@/components/site/measurement";
import { JsonLd } from "@/components/site/json-ld";
import { getPublished, getPublishedBySlugs, getTopics, TOOL_LINKS } from "@/modules/content/public";
import { renderMarkdown } from "@/modules/content/markdown";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = await getPublished("article", slug).catch(() => null);
  if (!item) return { title: "Guide not found", robots: { index: false } };
  return {
    title: item.title,
    description: item.summary,
    alternates: { canonical: `/learn/${item.slug}` },
    openGraph: { type: "article", title: item.title, description: item.summary, publishedTime: item.first_published_at, modifiedTime: item.published_at },
    ...(item.is_demo ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const item = await getPublished("article", slug);
  if (!item) notFound();
  const [{ html, headings }, topics, related] = await Promise.all([
    Promise.resolve(renderMarkdown(item.body_markdown)),
    getTopics(),
    getPublishedBySlugs(item.related_slugs),
  ]);
  const topic = topics.find((t) => t.slug === item.topic);
  const tool = item.related_tool ? TOOL_LINKS[item.related_tool] : null;

  return (
    <>
      <TrackView dimension={`article:${item.slug}`} />
      <Container className="pt-8">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <ol className="flex flex-wrap gap-1.5">
            <li><Link href="/learn" className="hover:underline">Guides</Link> /</li>
            {topic && <li><Link href={`/learn?topic=${topic.slug}`} className="hover:underline">{topic.name}</Link></li>}
          </ol>
        </nav>
      </Container>
      <Container className="grid gap-10 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <article className="min-w-0">
          <header className="max-w-[68ch]">
            <div className="flex flex-wrap gap-2">
              {topic && <Badge tone="teal">{topic.name}</Badge>}
              {item.is_demo && <Badge tone="danger">Demo fixture — not reviewed content</Badge>}
            </div>
            <h1 className="mt-3 text-[2.1rem] font-semibold leading-[1.1] sm:text-5xl">{item.title}</h1>
            <p className="mt-4 text-xl leading-relaxed text-muted">{item.summary}</p>
            <ArticleMeta item={item} />
          </header>
          {item.is_demo && (
            <Alert tone="warning" className="mt-6 max-w-[68ch]" title="Demonstration content">
              This copy was published by a local fixture so the interface can be reviewed. It has not been reviewed by a qualified person.
            </Alert>
          )}
          <div className="prose-hm mt-10" dangerouslySetInnerHTML={{ __html: html }} />
          <Corrections corrections={item.corrections} />
          {tool && (
            <aside className="mt-10 flex max-w-[68ch] flex-col gap-4 rounded-2xl bg-navy p-6 text-paper sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Calculator aria-hidden className="size-7 text-amber" />
                <p className="font-display text-xl font-semibold">Run your own numbers</p>
              </div>
              <Link href={tool.href} className="inline-flex h-11 items-center gap-2 rounded-lg bg-amber px-5 font-semibold text-navy">
                {tool.title} <ArrowRight aria-hidden className="size-4" />
              </Link>
            </aside>
          )}
          <div className="max-w-[68ch]">
            <Sources sources={item.sources} />
            <p className="mt-8 text-sm text-muted">
              Educational information only — not financial, legal, or tax advice, and not an offer to lend. Spot an error?{" "}
              <Link href="/editorial-policy#corrections" className="text-teal-dark underline">How we handle corrections</Link>.
            </p>
            <SponsorUnit slot="guide_inline" className="mt-10" />
          </div>
        </article>
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {headings.length > 2 && (
            <nav aria-label="On this page" className="rounded-xl border border-line bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">On this page</p>
              <ul className="mt-3 space-y-2 text-sm">
                {headings.map((h) => (
                  <li key={h.id}><a href={`#${h.id}`} className="text-navy hover:text-teal-dark hover:underline">{h.text}</a></li>
                ))}
              </ul>
            </nav>
          )}
        </aside>
      </Container>
      {related.length > 0 && (
        <Container className="pb-12">
          <h2 className="text-2xl font-semibold">Keep reading</h2>
          <ul className="mt-6 grid gap-5 md:grid-cols-3">
            {related.filter((r) => r.kind === "article").map((r) => (
              <li key={r.slug}><GuideCard slug={r.slug} title={r.title} summary={r.summary} isDemo={r.is_demo} /></li>
            ))}
          </ul>
        </Container>
      )}
      <Container>
        <div className="on-dark grid gap-6 rounded-3xl bg-navy p-6 text-paper sm:p-10 lg:grid-cols-2 lg:items-center">
          <h2 className="text-2xl font-semibold text-paper">Like this? Get new guides by email.</h2>
          <NewsletterSignup source="article" />
        </div>
      </Container>
      {!item.is_demo && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Article",
            headline: item.title,
            description: item.summary,
            datePublished: item.first_published_at,
            dateModified: item.published_at,
            author: { "@type": "Person", name: item.author_name },
            publisher: { "@type": "Organization", name: SITE.name },
            mainEntityOfPage: `${SITE.url}/learn/${item.slug}`,
            ...(item.reviewer_name ? { reviewedBy: { "@type": "Person", name: item.reviewer_name } } : {}),
          }}
        />
      )}
    </>
  );
}
