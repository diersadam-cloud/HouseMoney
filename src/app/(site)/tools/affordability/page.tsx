import type { Metadata } from "next";
import { PageHeader, Container } from "@/components/site/page-header";
import { AffordabilityCalculator } from "@/components/calculators/affordability-calculator";
import { AssumptionNote } from "@/components/calculators/assumption-note";
import { loadAssumptions } from "@/modules/calculators/assumptions/load";
import { CalculatorJsonLd } from "@/components/site/json-ld";

export const metadata: Metadata = {
  title: "Home affordability calculator",
  description: "An illustrative budget estimate: see what price range fits your income, debts, and down payment under ratio assumptions you control — and compare it with a comfortable monthly budget.",
  alternates: { canonical: "/tools/affordability" },
};

export default async function Page() {
  const snap = await loadAssumptions();
  return (
    <>
      <PageHeader
        eyebrow="Calculator"
        title="How much house fits your budget?"
        intro="An illustrative budget estimate — not an approval. Adjust the assumptions and watch which limit actually binds."
      >
        <div className="mt-4">
          <AssumptionNote snapshot={snap} />
        </div>
      </PageHeader>
      <Container className="pb-28 lg:pb-20">
        <AffordabilityCalculator
          defaults={snap.values.affordability}
          rateLabel={snap.values.rateLabel}
          miBasis={snap.values.illustrativeMortgageInsurance.basis}
          miRate={snap.values.illustrativeMortgageInsurance.annualPercentOfLoan}
        />
      </Container>
      <CalculatorJsonLd name="Home affordability calculator" path="/tools/affordability" />
    </>
  );
}
