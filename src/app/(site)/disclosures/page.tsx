import type { Metadata } from "next";
import { LegalPage, Operator } from "@/components/site/legal";

export const metadata: Metadata = { title: "Advertising & educational disclosures", alternates: { canonical: "/disclosures" } };

export default function DisclosuresPage() {
  return (
    <LegalPage title="Advertising & educational disclosures">
      <h2>Who we are</h2>
      <p>House Money, operated by <Operator />, is an independent educational publisher. We are not a lender, broker, or loan originator; we don&apos;t take loan applications, make credit decisions, or refer you to lenders. We are not affiliated with or endorsed by any government agency, including HUD, FHA, VA, USDA, the CFPB, Fannie Mae, or Freddie Mac.</p>
      <h2>How we make money</h2>
      <p>House Money earns revenue by selling advertising placements and sponsorships for fixed, agreed fees that pay for defined media services — for example, a labeled spot on a page or a sponsored segment in a video.</p>
      <ul>
        <li>We do not charge or accept fees based on inquiries, applications, approvals, loan amounts, or closings.</li>
        <li>We do not sell leads or share visitor or subscriber information with advertisers.</li>
        <li>Sponsors have no control over our guides, conclusions, or calculator results. Calculator formulas run independently of any advertising.</li>
      </ul>
      <h2>How ads are labeled</h2>
      <p>Paid placements on this site are labeled “Advertisement” or “Sponsored by [sponsor]” right next to the content, and sponsor links are marked as sponsored. Sponsored segments in videos are disclosed in the video and on its episode page.</p>
      <h2>Mortgage product advertising</h2>
      <p>If an advertiser promotes specific mortgage products or terms, that advertising must include the disclosures the law requires, and it is reviewed before it runs. Our general educational disclaimer does not replace those requirements.</p>
      <h2>Educational content</h2>
      <p>Guides and calculators are general education. Example rates are labeled examples, not current market rates. An interest rate is different from an APR. Your actual costs depend on your lender, property, and transaction.</p>
    </LegalPage>
  );
}
