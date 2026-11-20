import { issueFormToken } from "@/lib/security/form-token";
import { NewsletterForm } from "./newsletter-form";
import type { NewsletterSource } from "@/modules/subscriptions/consent";

export function NewsletterSignup({ source, variant = "panel" }: { source: NewsletterSource; variant?: "panel" | "inline" }) {
  return <NewsletterForm token={issueFormToken("newsletter")} source={source} variant={variant} turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />;
}
