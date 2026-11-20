import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/site/page-header";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { VideoPlayer } from "@/components/site/video-player";
import { Sources, Corrections } from "@/components/site/article-meta";
import { GuideCard } from "@/components/site/content-cards";
import { SponsorUnit } from "@/components/advertising/sponsor-unit";
import { TrackView } from "@/components/site/measurement";
import { JsonLd } from "@/components/site/json-ld";
import { getPublished, getPublishedBySlugs, TOOL_LINKS } from "@/modules/content/public";
import { renderMarkdown } from "@/modules/content/markdown";
import { parseChapters, formatTimestamp } from "@/modules/content/video";
import { formatDate } from "@/lib/utils";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const v = await getPublished("video", slug).catch(() => null);
  if (!v) return { title: "Episode not found", robots: { index: false } };
  return { title: v.title, description: v.summary, alternates: { canonical: `/videos/${v.slug}` }, ...(v.is_demo ? { robots: { index: false } } : {}) };
}

export default async function VideoPage({ params }: Props) {
  const { slug } = await params;
  const v = await getPublished("video", slug);
  if (!v || !v.youtube_id) notFound();
  const chapters = parseChapters(v.chapters);
  const related = await getPublishedBySlugs(v.related_slugs);
  const tool = v.related_tool ? TOOL_LINKS[v.related_tool] : null;
  const { html } = renderMarkdown(v.body_markdown);

  return (
    <>
      <TrackView dimension={`video:${v.slug}`} />
      <Container className="grid gap-10 pb-16 pt-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <Badge tone="navy">Episode</Badge>
            {v.is_demo && <Badge tone="danger">Demo fixture — placeholder video ID</Badge>}
          </div>
          <h1 className="mt-3 text-[2rem] font-semibold leading-tight sm:text-5xl">{v.title}</h1>
          <p className="mt-3 text-lg text-muted">{v.summary}</p>
          {v.sponsorship_disclosure && (
            <Alert tone="warning" title="Sponsorship disclosure" className="mt-5">{v.sponsorship_disclosure}</Alert>
          )}
          <div className="mt-6"><VideoPlayer youtubeId={v.youtube_id} title={v.title} chapters={chapters} /></div>
          {v.body_markdown && <div className="prose-hm mt-8" dangerouslySetInnerHTML={{ __html: html }} />}
          <section aria-labelledby="transcript" className="mt-10">
            <h2 id="transcript" className="text-xl font-semibold">Transcript</h2>
            {v.transcript ? (
              <details className="mt-3 rounded-xl border border-line bg-white p-4" open={!chapters.length}>
                <summary className="cursor-pointer font-semibold text-teal-dark">Read the full transcript</summary>
                <div className="mt-4 max-w-[68ch] whitespace-pre-line text-[1rem] leading-relaxed text-ink">{v.transcript}</div>
              </details>
            ) : (
              <p className="mt-2 text-muted">A transcript for this episode is being prepared.</p>
            )}
          </section>
          <Corrections corrections={v.corrections} />
          <Sources sources={v.sources} />
        </div>
        <aside className="space-y-6">
          <div className="rounded-xl border border-line bg-white p-4 text-sm">
            <p>Published {formatDate(v.first_published_at)}</p>
            {v.reviewer_name && v.reviewed_at && <p className="mt-1 text-muted">Reviewed {formatDate(v.reviewed_at)} by {v.reviewer_name}</p>}
            {chapters.length > 0 && <p className="mt-1 text-muted">{chapters.length} chapters · ends {formatTimestamp(chapters.at(-1)!.seconds)}+</p>}
          </div>
          {tool && (
            <Link href={tool.href} className="block rounded-xl bg-navy p-5 text-paper hover:bg-navy-700">
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-amber">Related tool</span>
              <span className="mt-1 block font-display text-lg font-semibold">{tool.title}</span>
            </Link>
          )}
          {related.filter((r) => r.kind === "article").map((r) => (
            <GuideCard key={r.slug} slug={r.slug} title={r.title} summary={r.summary} isDemo={r.is_demo} />
          ))}
          <SponsorUnit slot="video_sidebar" />
        </aside>
      </Container>
      {!v.is_demo && (
        <JsonLd data={{ "@context": "https://schema.org", "@type": "VideoObject", name: v.title, description: v.summary, uploadDate: v.first_published_at, embedUrl: `https://www.youtube-nocookie.com/embed/${v.youtube_id}`, thumbnailUrl: `https://i.ytimg.com/vi/${v.youtube_id}/hqdefault.jpg`, ...(v.transcript ? { transcript: v.transcript.slice(0, 5000) } : {}), publisher: { "@type": "Organization", name: SITE.name } }} />
      )}
    </>
  );
}
