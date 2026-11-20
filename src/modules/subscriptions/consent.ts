/** The exact consent language shown next to the newsletter checkbox. Changing it requires a new version. */
export const NEWSLETTER_CONSENT_VERSION = "newsletter-v1-2026-11";
export const NEWSLETTER_CONSENT_TEXT =
  "Email me the House Money newsletter. I can unsubscribe at any time. House Money uses my email address only to send this newsletter and does not sell it.";
export const NEWSLETTER_SOURCES = ["home", "article", "video", "start-here", "tools", "footer", "newsletter-page"] as const;
export type NewsletterSource = (typeof NEWSLETTER_SOURCES)[number];
