import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Home, Wallet } from "lucide-react";
import { PageHeader, Container } from "@/components/site/page-header";
import { SponsorUnit } from "@/components/advertising/sponsor-unit";

export const metadata: Metadata = {
  title: "Homebuying calculators",
  description: "Free mortgage payment, affordability, and cash-to-close calculators. Your numbers stay in your browser.",
  alternates: { canonical: "/tools" },
};

export const TOOLS = [
  { href: "/tools/affordability", title: "Affordability", blurb: "What price range fits your income, debts, and down payment — under assumptions you control.", Icon: Home },
  { href: "/tools/mortgage-payment", title: "Mortgage payment", blurb: "Every piece of the monthly bill, plus where the money goes over the life of the loan.", Icon: Calculator },
  { href: "/tools/cash-to-close", title: "Cash to close", blurb: "Down payment, fees, prepaids, escrow, and credits — the full check you bring to closing.", Icon: Wallet },
];

export default function ToolsPage() {
  return (
    <>
      <PageHeader eyebrow="Tools" title="Calculators that show their work" intro="Each tool explains its assumptions, prints a report you keep, and runs entirely in your browser. No sign-up, no saved data, no sales calls." />
      <Container className="space-y-10 pb-12">
        <ul className="grid gap-5 md:grid-cols-3">
          {TOOLS.map(({ href, title, blurb, Icon }) => (
            <li key={href}>
              <Link href={href} className="group flex h-full flex-col rounded-2xl border border-line bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-teal">
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-teal-50 text-teal-dark">
                  <Icon aria-hidden className="size-6" />
                </span>
                <h2 className="mt-4 text-2xl font-semibold">{title}</h2>
                <p className="mt-2 flex-1 text-muted">{blurb}</p>
                <span className="mt-5 inline-flex items-center gap-1 font-semibold text-teal-dark">
                  Open calculator <ArrowRight aria-hidden className="size-4 transition group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="rounded-2xl bg-paper-200 p-6 text-[0.95rem] leading-relaxed">
          <h2 className="text-xl font-semibold">How these calculators work</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>Fixed-rate, educational scenarios only — no program-specific underwriting or eligibility decisions.</li>
            <li>Starting values are labeled examples, never &ldquo;today&apos;s rate.&rdquo; Replace them with your own numbers.</li>
            <li>The interest rate you enter is not the APR, which also reflects certain loan costs.</li>
            <li>Formulas, rounding, and limits are documented in our <Link href="/editorial-policy#calculators" className="font-semibold text-teal-dark underline">editorial policy</Link>.</li>
          </ul>
        </div>
        <SponsorUnit slot="tools_directory" />
      </Container>
    </>
  );
}
