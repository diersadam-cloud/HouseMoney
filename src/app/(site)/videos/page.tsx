import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Container } from "@/components/site/page-header";
import { GuideCard, VideoCard } from "@/components/site/content-cards";
import { NewsletterSignup } from "@/components/forms/newsletter-signup";
import { listPublished } from "@/modules/content/public";
import { businessConfig } from "@/config/business";

export const metadata: Metadata = {
  title: "Videos",
  description: "House Money episodes on homebuying, mortgages, and the real costs of owning — with chapters, transcripts, and related tools.",
  alternates: { canonical: "/videos" },
};

export default async function VideosPage() {
  const [videos, guides] = await Promise.all([listPublished("video").catch(() => null), listPublished("article", 3).catch(() => [])]);
  const { config } = businessConfig();
  return (
    <>
      <PageHeader eyebrow="Videos" title="Episodes" intro="Every episode comes with chapters, a full transcript, and the calculator or guide that goes with it." />
      <Container className="pb-16">
        {videos === null ? (
          <p role="alert" className="rounded-xl bg-danger-50 p-4">The video library couldn&apos;t load right now. Please try again shortly.</p>
        ) : videos.length > 0 ? (
          <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {videos.map((v) => (
              <li key={v.slug}><VideoCard slug={v.slug} title={v.title} summary={v.summary} isDemo={v.is_demo} sponsored={Boolean(v.sponsorship_disclosure)} /></li>
            ))}
          </ul>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div className="rounded-2xl border border-dashed border-line bg-white p-6 sm:p-8">
              <h2 className="text-2xl font-semibold">Episodes are coming</h2>
              <p className="mt-3 text-muted">
                The first House Money episodes are in production. When they&apos;re published, you&apos;ll find each one here with chapters and a transcript.
                {config.youtubeChannelUrl && (
                  <> You can also follow the <a href={config.youtubeChannelUrl} rel="noopener" className="font-semibold text-teal-dark underline">YouTube channel</a>.</>
                )}
              </p>
              <p className="mt-3 text-muted">Want a heads-up when the first one drops?</p>
              <div className="mt-4"><NewsletterSignup source="video" variant="inline" /></div>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Meanwhile, start here</h2>
              {guides.length > 0 ? (
                <ul className="mt-4 space-y-4">
                  {guides.map((g) => (<li key={g.slug}><GuideCard slug={g.slug} title={g.title} summary={g.summary} isDemo={g.is_demo} /></li>))}
                </ul>
              ) : (
                <ul className="mt-4 space-y-3 text-[0.95rem]">
                  <li><Link href="/start-here" className="font-semibold text-teal-dark underline">The first-time buyer path</Link></li>
                  <li><Link href="/tools/affordability" className="font-semibold text-teal-dark underline">Find your homebuying budget</Link></li>
                  <li><Link href="/tools/mortgage-payment" className="font-semibold text-teal-dark underline">Break down a mortgage payment</Link></li>
                </ul>
              )}
            </div>
          </div>
        )}
      </Container>
    </>
  );
}
