import type { Metadata } from "next";
import { PageHeader, Container } from "@/components/site/page-header";
import { PaymentCalculator } from "@/components/calculators/payment-calculator";
import { AssumptionNote } from "@/components/calculators/assumption-note";
import { loadAssumptions } from "@/modules/calculators/assumptions/load";
import { CalculatorJsonLd } from "@/components/site/json-ld";

export const metadata: Metadata = {
  title: "Mortgage payment calculator",
  description: "See every piece of a fixed-rate mortgage payment — principal, interest, taxes, insurance, HOA, and mortgage insurance — with an amortization schedule. Runs in your browser.",
  alternates: { canonical: "/tools/mortgage-payment" },
};

export default async function Page() {
  const snap = await loadAssumptions();
  return (
    <>
      <PageHeader
        eyebrow="Calculator"
        title="Mortgage payment calculator"
        intro="Break a monthly payment into the parts that actually show up on the bill. Your numbers stay in this browser — we never see them."
      >
        <div className="mt-4">
          <AssumptionNote snapshot={snap} />
        </div>
      </PageHeader>
      <Container className="pb-28 lg:pb-20">
        <PaymentCalculator
          defaults={snap.values.payment}
          rateLabel={snap.values.rateLabel}
          miBasis={snap.values.illustrativeMortgageInsurance.basis}
          miRate={snap.values.illustrativeMortgageInsurance.annualPercentOfLoan}
        />
      </Container>
      <CalculatorJsonLd name="Mortgage payment calculator" path="/tools/mortgage-payment" />
    </>
  );
}
