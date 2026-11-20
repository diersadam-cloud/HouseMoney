import type { Metadata } from "next";
import { PageHeader, Container } from "@/components/site/page-header";
import { CashToCloseCalculator } from "@/components/calculators/cash-to-close-calculator";
import { AssumptionNote } from "@/components/calculators/assumption-note";
import { loadAssumptions } from "@/modules/calculators/assumptions/load";
import { CalculatorJsonLd } from "@/components/site/json-ld";

export const metadata: Metadata = {
  title: "Cash to close estimator",
  description: "Estimate the cash you'll bring to closing: down payment, fees, points, prepaids, and escrow, minus credits and earnest money already paid.",
  alternates: { canonical: "/tools/cash-to-close" },
};

export default async function Page() {
  const snap = await loadAssumptions();
  return (
    <>
      <PageHeader
        eyebrow="Calculator"
        title="Cash to close estimator"
        intro="The down payment is only part of the check. Itemize the rest, subtract credits, and see what's left to bring on closing day."
      >
        <div className="mt-4">
          <AssumptionNote snapshot={snap} />
        </div>
      </PageHeader>
      <Container className="pb-28 lg:pb-20">
        <CashToCloseCalculator defaults={snap.values.cashToClose} />
      </Container>
      <CalculatorJsonLd name="Cash to close estimator" path="/tools/cash-to-close" />
    </>
  );
}
