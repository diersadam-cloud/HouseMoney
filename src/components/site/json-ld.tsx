import { headers } from "next/headers";
import { SITE } from "@/config/site";

/** JSON-LD script with the request's CSP nonce. Content is server-generated, never user HTML. */
export async function JsonLd({ data }: { data: Record<string, unknown> }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: json }} />;
}

export function CalculatorJsonLd({ name, path }: { name: string; path: string }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name,
        url: `${SITE.url}${path}`,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Any (web browser)",
        isAccessibleForFree: true,
        publisher: { "@type": "Organization", name: SITE.name },
      }}
    />
  );
}
