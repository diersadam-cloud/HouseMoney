import type { Metadata } from "next";
import { PageHeader, Container } from "@/components/site/page-header";
import { CALCULATION_ENGINE_VERSION } from "@/modules/calculators/engine";

export const metadata: Metadata = { title: "Editorial policy", description: "How House Money sources, reviews, corrects, and separates editorial content from advertising.", alternates: { canonical: "/editorial-policy" } };

export default function EditorialPolicyPage() {
  return (
    <>
      <PageHeader eyebrow="Standards" title="Editorial policy" intro="Jokes are allowed. Making things up is not. Here's how we keep it that way." />
      <Container className="pb-16">
        <div className="prose-hm">
          <h2 id="sources">Sources</h2>
          <p>We build guides on primary sources wherever possible: federal regulations, official consumer publications from agencies such as the Consumer Financial Protection Bureau, official forms such as the Loan Estimate, and documentation published by the organizations that set program rules. Each guide lists its sources with links. When a fact can&apos;t be verified, it stays out of the guide until it can.</p>

          <h2 id="review">Review</h2>
          <p>Every guide and episode page moves through the same workflow: draft, submitted, reviewed, published. A reviewer approves one exact version; any later edit needs a fresh review before it can go live. Editing a draft never changes what readers see until that new version is approved and published.</p>
          <ul>
            <li>We show a reviewer&apos;s name only when that person actually reviewed the published version, along with the qualification we verified. A job title alone doesn&apos;t make someone a reviewer.</li>
            <li>People can&apos;t approve their own work.</li>
            <li>“Reviewed” dates are the date a review actually happened. We never refresh them automatically.</li>
            <li>Each published guide has a next-review date, and our editors work through a review-due queue.</li>
          </ul>

          <h2 id="corrections">Corrections</h2>
          <p>If we get something wrong, we fix it and add a dated correction note to the page explaining what changed. Corrections go through review like any other change. To report an error, contact us using the details in our privacy notice.</p>

          <h2 id="independence">Independence from advertisers</h2>
          <p>Advertising pays for House Money, and it never buys editorial influence. Sponsors don&apos;t review or approve our guides, can&apos;t change calculator results, and don&apos;t receive information about our readers. Paid placements are labeled “Advertisement” or “Sponsored by [sponsor],” and sponsored video segments are disclosed. See our <a href="/disclosures">disclosures</a>.</p>

          <h2 id="calculators">How our calculators work</h2>
          <p>Our calculators run entirely in your browser using a shared, versioned calculation engine (currently v{CALCULATION_ENGINE_VERSION}). Your entries are not sent to us.</p>
          <ul>
            <li><strong>Loans:</strong> fixed-rate, fully amortizing, monthly payments. Monthly rate = annual rate ÷ 12. Payment = P × r ÷ (1 − (1 + r)<sup>−n</sup>), or P ÷ n at 0%.</li>
            <li><strong>Rounding:</strong> the scheduled payment and each month&apos;s interest are rounded to the cent (half up). The final payment repays the exact remaining balance, so principal always adds up to the loan amount.</li>
            <li><strong>Rates:</strong> starting rates are labeled examples, not today&apos;s market rates. The rate you enter is the note rate, not the APR.</li>
            <li><strong>Mortgage insurance:</strong> entered by you, or an illustrative estimate whose basis is shown. We don&apos;t apply a universal rate or predict cancellation dates.</li>
            <li><strong>Affordability:</strong> an illustrative budget estimate. The housing-payment ceiling is the lower of income × your housing ratio and income × your total-debt ratio minus existing debts. Ratios are editable budgeting assumptions, not lender rules.</li>
            <li><strong>Cash to close:</strong> down payment + fees + points + prepaids + initial escrow − credits, minus earnest money already paid. Points are a percentage of the loan principal.</li>
            <li><strong>Limits:</strong> prices and incomes up to $100 million, rates from 0% to 30%, terms from 1 to 40 years. Invalid or out-of-range entries show an error instead of a result.</li>
            <li><strong>Starting values</strong> come from a versioned snapshot that an editor must review before it&apos;s labeled reviewed. Changing them requires a new review; changing formulas requires code review and passing financial tests.</li>
          </ul>

          <h2 id="tone">Tone</h2>
          <p>We use humor to make hard topics approachable — never at the expense of accuracy, and never about people&apos;s financial situations.</p>
        </div>
      </Container>
    </>
  );
}
