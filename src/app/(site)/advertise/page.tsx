import type { Metadata } from "next";
import { PageHeader, Container } from "@/components/site/page-header";
import { InquiryForm } from "@/components/forms/inquiry-form";
import { issueFormToken } from "@/lib/security/form-token";
import { CheckCircle2, XCircle } from "lucide-react";

export const metadata: Metadata = { title: "Advertise with House Money", description: "Sponsorship and advertising opportunities with House Money: labeled placements and sponsored segments for fixed, agreed fees.", alternates: { canonical: "/advertise" } };

export default function AdvertisePage() {
  return (
    <>
      <PageHeader eyebrow="Advertise" title="Sponsor useful homebuying education" intro="We offer labeled website placements and sponsored video segments for fixed, agreed fees. Here's how it works — and what we don't do." />
      <Container className="grid gap-12 pb-16 lg:grid-cols-[1fr_1.15fr]">
        <div className="space-y-8">
          <section>
            <h2 className="text-2xl font-semibold">What you can buy</h2>
            <ul className="mt-4 space-y-3 text-[0.97rem]">
              {[
                "Website placements: one clearly labeled text-and-image unit on the homepage, guide pages, episode pages, or the calculator directory.",
                "Video sponsorships: a disclosed sponsor segment in an episode, with the disclosure repeated on the episode page.",
                "Documented delivery: a campaign record with dates, approved creative, and aggregate placement counts.",
              ].map((t) => (
                <li key={t} className="flex gap-2.5"><CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />{t}</li>
              ))}
            </ul>
          </section>
          <section>
            <h2 className="text-2xl font-semibold">What we don&apos;t do</h2>
            <ul className="mt-4 space-y-3 text-[0.97rem]">
              {[
                "Sell leads, share reader or subscriber data, or give advertisers access to any consumer information.",
                "Price by inquiries, applications, approvals, loan amounts, or closings.",
                "Let sponsors review, change, or influence guides, conclusions, or calculator results.",
                "Run third-party ad scripts or tracking pixels. We serve approved image and text creative only.",
              ].map((t) => (
                <li key={t} className="flex gap-2.5"><XCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />{t}</li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl bg-paper-200 p-5 text-[0.95rem] leading-relaxed">
            <h2 className="text-xl font-semibold">Before a campaign runs</h2>
            <p className="mt-2">We verify the sponsor&apos;s identity, agree on a fixed fee and defined deliverables, and approve each creative version. Ads for specific mortgage products must include the disclosures the law requires; we keep campaign records for at least 24 months after the ad last runs. Audience details are shared during discussions once we have verified data to share.</p>
          </section>
        </div>
        <section aria-labelledby="inquiry" className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-8">
          <h2 id="inquiry" className="text-2xl font-semibold">Start a conversation</h2>
          <p className="mt-2 text-muted">Tell us about your organization and goals. A person will reply.</p>
          <div className="mt-6"><InquiryForm token={issueFormToken("inquiry")} /></div>
        </section>
      </Container>
    </>
  );
}
