import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Container } from "@/components/site/page-header";
import { businessConfig } from "@/config/business";

export const metadata: Metadata = { title: "About House Money", description: "Why House Money exists and how we work.", alternates: { canonical: "/about" } };

export default function AboutPage() {
  const { config } = businessConfig();
  return (
    <>
      <PageHeader eyebrow="About" title="Mortgage education with the nonsense removed" intro="House Money makes entertaining videos and practical tools that help first-time buyers understand what they're signing up for." />
      <Container className="grid gap-12 pb-16 lg:grid-cols-[1.4fr_1fr]">
        <div className="prose-hm">
          <h2>Why we exist</h2>
          <p>Buying a first home involves a lot of new vocabulary, big numbers, and people who all seem to be in a hurry. Our job is to slow the important parts down: what the payment really includes, how much cash you&apos;ll need, and how to compare offers.</p>
          <p>The videos make it watchable. The guides make it checkable. The calculators make it yours.</p>
          <h2>What we are — and aren&apos;t</h2>
          <p>We&apos;re an independent educational publisher. We don&apos;t lend money, take applications, refer you to lenders, or sell your information. We earn money from clearly labeled advertising sold for fixed fees, and advertisers don&apos;t influence what we publish. Details are in our <Link href="/disclosures">disclosures</Link>.</p>
          <h2>How we work</h2>
          <p>Guides cite primary sources and are reviewed before publication. Calculators document their formulas and assumptions. When we get something wrong, we correct it and say so. Read the full <Link href="/editorial-policy">editorial policy</Link>.</p>
        </div>
        <aside>
          <div className="rounded-2xl border border-line bg-white p-6">
            <h2 className="text-xl font-semibold">The team</h2>
            {config.team.length > 0 ? (
              <ul className="mt-4 space-y-5">
                {config.team.map((m) => (
                  <li key={m.name}>
                    <p className="font-semibold text-navy">{m.name}</p>
                    <p className="text-sm text-teal-dark">{m.role}</p>
                    {m.bio && <p className="mt-1 text-sm text-muted">{m.bio}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted">We&apos;ll introduce the people behind House Money here once their details are confirmed. We only list verified names, roles, and credentials.</p>
            )}
          </div>
          {config.youtubeChannelUrl && (
            <a href={config.youtubeChannelUrl} rel="noopener" className="mt-4 block rounded-2xl bg-navy p-6 font-semibold text-paper hover:bg-navy-700">Watch House Money on YouTube →</a>
          )}
        </aside>
      </Container>
    </>
  );
}
