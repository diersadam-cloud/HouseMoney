import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { PageHeader, Container } from "@/components/site/page-header";
import { NewsletterSignup } from "@/components/forms/newsletter-signup";
import { LEARNING_PATH } from "@/modules/content/learning-path";
import { getPublishedBySlugs } from "@/modules/content/public";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Start here: the first-time homebuyer path",
  description: "A five-step path for first-time buyers: budget, payment, cash, comparing offers, and owning — with guides and calculators for each step.",
  alternates: { canonical: "/start-here" },
};

export default async function StartHerePage() {
  const slugs = LEARNING_PATH.flatMap((s) => [...s.guides]);
  const published = await getPublishedBySlugs(slugs).catch(() => []);
  const bySlug = new Map(published.filter((p) => p.kind === "article").map((p) => [p.slug, p]));
  return (
    <>
      <PageHeader eyebrow="Start here" title="Your first-home learning path" intro="Buying a first home is a sequence of decisions. Take them in order, and each one gets easier. Every step pairs reading with a tool you can run on your own numbers." />
      <Container className="pb-16">
        <ol className="relative space-y-6 border-l-2 border-line pl-6 sm:pl-10">
          {LEARNING_PATH.map((step, i) => (
            <li key={step.id} className="relative">
              <span aria-hidden className="num absolute -left-[2.35rem] top-0 inline-flex size-9 items-center justify-center rounded-full bg-navy font-display font-semibold text-amber sm:-left-[3.35rem]">{i + 1}</span>
              <div className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6">
                <h2 className="text-2xl font-semibold"><span className="sr-only">Step {i + 1}: </span>{step.title}</h2>
                <p className="mt-2 max-w-2xl text-muted">{step.detail}</p>
                <ul className="mt-4 space-y-2">
                  {step.guides.map((slug) => {
                    const g = bySlug.get(slug);
                    return (
                      <li key={slug}>
                        {g ? (
                          <Link href={`/learn/${slug}`} className="inline-flex items-center gap-2 font-semibold text-teal-dark underline underline-offset-2">
                            {g.title} {g.is_demo && <Badge tone="danger">Demo</Badge>}
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-2 text-muted"><Clock aria-hidden className="size-4" /> Guide in editorial review</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {step.tool && (
                  <Link href={step.tool.href} className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-teal px-4 text-sm font-semibold text-white hover:bg-teal-dark">
                    {step.tool.label} <ArrowRight aria-hidden className="size-4" />
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-12 max-w-xl rounded-2xl border border-line bg-white p-6">
          <h2 className="text-xl font-semibold">Get each new guide as it&apos;s published</h2>
          <div className="mt-4"><NewsletterSignup source="start-here" variant="inline" /></div>
        </div>
      </Container>
    </>
  );
}
