import Link from "next/link";
import { Wordmark } from "./logo";
import { businessConfig } from "@/config/business";

export function SiteFooter() {
  const { config } = businessConfig();
  const year = new Date().getUTCFullYear();
  return (
    <footer data-site-footer className="on-dark mt-24 bg-navy text-paper">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Wordmark tone="light" />
          <p className="max-w-sm text-sm leading-relaxed text-paper/85">
            Independent mortgage education. We are a publisher — not a lender, broker, or loan officer — and we don&apos;t
            take loan applications or sell your information.
          </p>
          {config.youtubeChannelUrl && (
            <a href={config.youtubeChannelUrl} className="inline-block text-sm font-semibold text-amber underline-offset-2 hover:underline" rel="noopener">
              Watch on YouTube
            </a>
          )}
        </div>
        <FooterCol title="Learn" links={[["/start-here", "Start here"], ["/learn", "Guides"], ["/videos", "Videos"], ["/tools", "Calculators"]]} />
        <FooterCol title="House Money" links={[["/about", "About"], ["/editorial-policy", "Editorial policy"], ["/advertise", "Advertise"], ["/unsubscribe", "Unsubscribe"]]} />
        <FooterCol title="Legal" links={[["/privacy", "Privacy"], ["/terms", "Terms"], ["/disclosures", "Disclosures"]]} />
      </div>
      <div className="border-t border-paper/15">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-paper/75 sm:px-6 md:flex-row md:justify-between">
          <p>
            © {year} {config.legalName ?? "House Money"}. Educational content only — not financial, legal, or tax advice, and not an offer to lend.
          </p>
          {config.socialLinks.length > 0 && (
            <ul className="flex gap-4">
              {config.socialLinks.map((s) => (
                <li key={s.url}>
                  <a href={s.url} rel="noopener" className="hover:underline">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h2 className="font-sans text-xs font-bold uppercase tracking-[0.14em] text-amber">{title}</h2>
      <ul className="mt-4 space-y-2.5">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="text-sm text-paper/90 hover:text-paper hover:underline underline-offset-2">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
