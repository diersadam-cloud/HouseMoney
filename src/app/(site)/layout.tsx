import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { EnvironmentBanner } from "@/components/site/environment-banner";
import { Measurement } from "@/components/site/measurement";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <EnvironmentBanner />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter />
      <Measurement />
    </>
  );
}
