import type { Metadata } from "next";
import { ContactLine, LegalPage, Operator } from "@/components/site/legal";

export const metadata: Metadata = { title: "Terms of use", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <p>These terms govern your use of the House Money website, operated by <Operator />. By using the site, you agree to them.</p>
      <h2>Educational information only</h2>
      <p>House Money is an educational publisher. We are not a lender, mortgage broker, loan originator, real estate agent, financial adviser, or law firm. Nothing on this site is financial, legal, tax, or investment advice, an offer to lend, or a commitment to extend credit.</p>
      <h2>Calculators</h2>
      <p>Our calculators produce illustrative estimates from the numbers you enter and from labeled example values. They support fixed-rate educational scenarios only. Results are not Loan Estimates, rate quotes, prequalification, preapproval, or approval, and they don&apos;t determine whether you qualify for any loan. Actual terms, payments, and costs come from lenders and your transaction documents. Our methods are described in our <a href="/editorial-policy#calculators">editorial policy</a>.</p>
      <h2>Accuracy</h2>
      <p>We work to keep content accurate and to correct errors promptly, but information can become outdated and rules change. Check important decisions with the relevant professionals and official sources.</p>
      <h2>Advertising and third-party links</h2>
      <p>Sponsored content is labeled. A link to another site, including a sponsor&apos;s site, isn&apos;t an endorsement, and we&apos;re not responsible for third-party sites, products, or services.</p>
      <h2>Acceptable use</h2>
      <p>Don&apos;t misuse the site: no attempts to break security, overload services, scrape at disruptive volume, submit false or abusive forms, or impersonate others.</p>
      <h2>Intellectual property</h2>
      <p>Site content, the House Money name, and logo belong to <Operator /> or its licensors. You may share links and brief quotations with attribution.</p>
      <h2>Disclaimers and limitation of liability</h2>
      <p>[To be finalized by counsel.] The site is provided “as is.” To the extent permitted by law, House Money is not liable for decisions made in reliance on educational content or calculator estimates.</p>
      <h2>Governing law</h2>
      <p>[To be determined by counsel.]</p>
      <h2>Changes and contact</h2>
      <p>We may update these terms and will post the effective date here. Questions: <ContactLine /></p>
    </LegalPage>
  );
}
