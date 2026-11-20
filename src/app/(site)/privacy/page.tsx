import type { Metadata } from "next";
import { ContactLine, LegalPage, Operator } from "@/components/site/legal";

export const metadata: Metadata = { title: "Privacy notice", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy notice">
      <p>This notice explains what information House Money, operated by <Operator />, collects through this website, why, and what we do with it. It describes how the site actually works today.</p>

      <h2>The short version</h2>
      <ul>
        <li><strong>Calculator entries never leave your browser.</strong> We don&apos;t receive, store, or log the numbers you type into our calculators.</li>
        <li>We collect your email address only if you ask for the newsletter, and you must confirm by email before you&apos;re subscribed.</li>
        <li>If you send an advertiser inquiry, we keep those business contact details to respond to that inquiry.</li>
        <li>We don&apos;t sell or share personal information, run targeted advertising, or build cross-site profiles.</li>
        <li>Our public pages set no tracking cookies. We count page and tool usage only in daily aggregate totals with no identifiers.</li>
      </ul>

      <h2>Information we collect</h2>
      <h3>Newsletter</h3>
      <p>Your email address; the consent wording you agreed to and its version; when you requested, confirmed, or ended your subscription; and which kind of page the form was on (for example, “article”). We store a one-way hash of each email address that has unsubscribed, so we can honor that choice even if the address is later re-entered.</p>
      <h3>Advertiser inquiries</h3>
      <p>Company name, your name, work email, optional phone and website, campaign interests, timing, and your message. We use these only to respond to that inquiry. Submitting an inquiry does not subscribe you to anything.</p>
      <h3>Aggregate usage counts</h3>
      <p>Daily totals such as “guide viewed,” “calculator started,” or “sponsor unit shown,” each tied only to a page or tool name. These counts contain no IP address, device ID, cookie, calculator value, or URL query. If your browser sends a Global Privacy Control or Do Not Track signal, your browser does not send these counts at all.</p>
      <h3>Security and abuse prevention</h3>
      <p>To limit spam, our server keeps short-lived counters keyed by a one-way, keyed hash of your IP address. These counters are deleted within about two days. Our hosting provider also keeps standard server request logs under its own retention settings; we configure our application logs to exclude form contents and calculator data.</p>
      <h3>Browser storage</h3>
      <p>The site uses your browser&apos;s session storage (cleared when you close the tab) to avoid counting the same view twice and to pass the numbers from the homepage quick check into the full calculator. This data stays on your device.</p>
      <h3>Staff accounts</h3>
      <p>For House Money staff only: account email, name, role, sign-in and multi-factor authentication data, and an audit history of editorial and administrative actions.</p>

      <h2>Embedded videos</h2>
      <p>Episode pages show a local placeholder. Nothing is requested from YouTube until you press play. After that, the player loads from YouTube&apos;s privacy-enhanced domain (youtube-nocookie.com), and Google&apos;s privacy policy applies to that player.</p>

      <h2>Service providers</h2>
      <p>We use service providers that process data on our behalf under their terms:</p>
      <ul>
        <li><strong>Supabase</strong> — database, file storage, and staff sign-in.</li>
        <li><strong>Vercel</strong> — website hosting and request logs.</li>
        <li><strong>Resend</strong> — sending confirmation and operational emails.</li>
      </ul>
      <p>[Operator to confirm the final provider list, data-processing agreements, and hosting regions before launch.]</p>

      <h2>How long we keep information</h2>
      <ul>
        <li>Newsletter records: while you&apos;re subscribed. After you unsubscribe, we keep the status, consent history, and a hashed suppression entry so we don&apos;t email you again.</li>
        <li>Unconfirmed sign-ups: confirmation links expire after 48 hours; unconfirmed records are deleted after 30 days.</li>
        <li>Advertiser inquiries: up to 24 months after receipt, unless they become part of a sponsorship record we must keep longer.</li>
        <li>Sponsorship records: at least 24 months after an ad last ran, longer where required or when a legal hold applies.</li>
        <li>Email delivery records: details needed to send a message are removed once it&apos;s sent or cancelled; delivery status rows are deleted after 90 days.</li>
        <li>Backups made by our database provider follow its backup retention schedule.</li>
      </ul>

      <h2>Your choices and requests</h2>
      <p>You can unsubscribe at any time from the link in any email or on our <a href="/unsubscribe">unsubscribe page</a>. To ask for a copy of your information, a correction, or deletion, contact us below. We may need to keep a hashed suppression entry so we can keep honoring your unsubscribe. We&apos;ll respond as required by the laws that apply to us.</p>
      <p>We honor Global Privacy Control signals. We don&apos;t sell or share personal information for cross-context behavioral advertising.</p>

      <h2>Children</h2>
      <p>This site is for adults planning a home purchase. It isn&apos;t directed to children under 13, and we don&apos;t knowingly collect their information.</p>

      <h2>Contact</h2>
      <p><ContactLine /></p>
    </LegalPage>
  );
}
