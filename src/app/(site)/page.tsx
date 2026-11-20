import Link from "next/link";
import { ArrowRight, BadgeCheck, Calculator, FileSearch, Home, Scale, Wallet } from "lucide-react";
import { Container } from "@/components/site/page-header";
import { AffordabilityTeaser } from "@/components/calculators/affordability-teaser";
import { GuideCard, VideoCard } from "@/components/site/content-cards";
import { NewsletterSignup } from "@/components/forms/newsletter-signup";
import { SponsorUnit } from "@/components/advertising/sponsor-unit";
import { loadAssumptions } from "@/modules/calculators/assumptions/load";
import { getTopics, listPublished } from "@/modules/content/public";
import { LEARNING_PATH } from "@/modules/content/learning-path";
import { JsonLd } from "@/components/site/json-ld";
import { SITE } from "@/config/site";

export default async function HomePage() {
  const [snap, guides, videos, topics] = await Promise.all([
    loadAssumptions(),
    listPublished("article", 6).catch(() => []),
    listPublished("video", 3).catch(() => []),
    getTopics(),
  ]);
  const topicName = Object.fromEntries(topics.map((t) => [t.slug, t.name]));

  return (
    <>
      <section className="relative overflow-hidden border-b border-line/60">
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[34rem] rounded-full bg-teal/10 blur-3xl" />
        <Container className="relative grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-navy">
              For first-time homebuyers
            </p>
            <h1 className="mt-5 text-[2.45rem] font-semibold leading-[1.05] sm:text-6xl">
              Buying a home is complicated. <span className="text-teal-dark">Understanding it shouldn&apos;t be.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted sm:text-xl">{SITE.tagline}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/tools/affordability" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-teal px-6 font-semibold text-white hover:bg-teal-dark">
                Find your homebuying budget <ArrowRight aria-hidden className="size-4" />
              </Link>
              <Link href="/learn" className="inline-flex h-12 items-center justify-center rounded-lg border border-navy/25 bg-white px-6 font-semibold text-navy hover:border-navy">
                Explore the guides
              </Link>
            </div>
          </div>
          <AffordabilityTeaser defaults={snap.values.affordability} />
        </Container>
      </section>

      <Container className="py-16">
        <SectionHeading eyebrow="Tools" title="Three calculators, zero sales calls" intro="Your numbers stay in your browser. Every result shows its assumptions." />
        <ul className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            { href: "/tools/affordability", title: "What can I afford?", blurb: "A price range from your income, debts, and down payment.", Icon: Home },
            { href: "/tools/mortgage-payment", title: "What's the payment?", blurb: "Principal, interest, taxes, insurance, HOA — itemized.", Icon: Calculator },
            { href: "/tools/cash-to-close", title: "How much cash at closing?", blurb: "Down payment, fees, prepaids, and credits, added up.", Icon: Wallet },
          ].map(({ href, title, blurb, Icon }) => (
            <li key={href}>
              <Link href={href} className="group flex h-full items-start gap-4 rounded-2xl border border-line bg-white p-5 shadow-card transition hover:border-teal">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-navy text-amber">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-display text-xl font-semibold text-navy">{title}</span>
                  <span className="mt-1 block text-[0.95rem] text-muted">{blurb}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>

      <section className="on-dark bg-navy py-16 text-paper">
        <Container>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber">First-time buyer path</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold text-paper sm:text-4xl">Five steps, in the order they actually happen</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-5">
            {LEARNING_PATH.map((step, i) => (
              <li key={step.id} className="rounded-2xl bg-navy-700 p-5">
                <span className="num font-display text-3xl font-semibold text-amber">{String(i + 1).padStart(2, "0")}</span>
                <p className="mt-2 font-semibold text-paper">{step.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-paper/80">{step.short}</p>
              </li>
            ))}
          </ol>
          <Link href="/start-here" className="mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-amber px-6 font-semibold text-navy hover:bg-[#e9a838]">
            Start the path <ArrowRight aria-hidden className="size-4" />
          </Link>
        </Container>
      </section>

      <Container className="py-16">
        <SectionHeading eyebrow="Videos" title="Episodes" />
        {videos.length > 0 ? (
          <ul className="mt-8 grid gap-5 md:grid-cols-3">
            {videos.map((v) => (
              <li key={v.slug}>
                <VideoCard slug={v.slug} title={v.title} summary={v.summary} isDemo={v.is_demo} sponsored={Boolean(v.sponsorship_disclosure)} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-line bg-white p-6 sm:p-8">
            <p className="font-display text-xl font-semibold text-navy">Episodes are coming.</p>
            <p className="mt-2 max-w-2xl text-muted">
              We&apos;re producing the first House Money videos now. Until they&apos;re published, the guides and calculators cover the same ground — start with
              the <Link href="/start-here" className="font-semibold text-teal-dark underline">first-time buyer path</Link>.
            </p>
          </div>
        )}
      </Container>

      <Container className="pb-16">
        <SectionHeading eyebrow="Guides" title="Featured guides" />
        {guides.length > 0 ? (
          <ul className="mt-8 grid gap-5 md:grid-cols-3">
            {guides.slice(0, 6).map((g) => (
              <li key={g.slug}>
                <GuideCard slug={g.slug} title={g.title} summary={g.summary} topicName={topicName[g.topic]} isDemo={g.is_demo} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-line bg-white p-6 sm:p-8">
            <p className="font-display text-xl font-semibold text-navy">Our first guides are in editorial review.</p>
            <p className="mt-2 max-w-2xl text-muted">
              Every guide is checked against primary sources before it&apos;s published. In the meantime, the <Link href="/tools" className="font-semibold text-teal-dark underline">calculators</Link> are ready to use.
            </p>
          </div>
        )}
        <div className="mt-10">
          <SponsorUnit slot="home_feature" />
        </div>
      </Container>

      <section className="border-y border-line/60 bg-white py-16">
        <Container className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">Editorial standards</p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Entertaining, yes. Made up, never.</h2>
            <Link href="/editorial-policy" className="mt-5 inline-flex items-center gap-1 font-semibold text-teal-dark underline underline-offset-2">
              Read our editorial policy <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2">
            {[
              { Icon: FileSearch, t: "Primary sources", d: "Guides cite regulators and official documents, linked so you can check them." },
              { Icon: BadgeCheck, t: "Named, qualified review", d: "We only show a reviewer when a qualified person actually reviewed that version." },
              { Icon: Scale, t: "Sponsors don't steer", d: "Advertising is labeled and never changes a guide's conclusions or a calculator's math." },
              { Icon: Calculator, t: "Math you can inspect", d: "Formulas, rounding, and limits are documented. Starting values are labeled examples." },
            ].map(({ Icon, t, d }) => (
              <li key={t} className="flex gap-3">
                <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-teal-dark" />
                <span>
                  <span className="block font-semibold text-navy">{t}</span>
                  <span className="mt-1 block text-[0.95rem] text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <Container id="newsletter" className="scroll-mt-24 pt-16">
        <div className="on-dark grid gap-8 rounded-3xl bg-navy p-6 text-paper sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold text-paper">Get the newsletter</h2>
            <p className="mt-3 text-paper/85">New guides and episodes, explained plainly. Occasional jokes. No spam, and you can leave anytime.</p>
          </div>
          <NewsletterSignup source="home" />
        </div>
      </Container>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebSite", name: SITE.name, url: SITE.url, description: SITE.description, potentialAction: { "@type": "SearchAction", target: `${SITE.url}/learn?q={search_term_string}`, "query-input": "required name=search_term_string" } }} />
    </>
  );
}

function SectionHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{title}</h2>
      {intro && <p className="mt-3 max-w-2xl text-lg text-muted">{intro}</p>}
    </div>
  );
}
