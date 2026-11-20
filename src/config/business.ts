import { z } from "zod";

/**
 * Business identity facts. These come ONLY from deployment configuration and
 * are never invented. Missing values are surfaced in the staff launch-readiness
 * view and in LAUNCH_READINESS.md; public pages show neutral fallbacks.
 */
const optionalText = z.string().trim().min(1).max(300).optional();
const teamMember = z.object({
  name: z.string().min(1).max(120),
  role: z.string().min(1).max(160),
  bio: z.string().max(1000).optional(),
  verified: z.literal(true),
});

const schema = z.object({
  legalName: optionalText,
  contactEmail: z.email().optional(),
  mailingAddress: optionalText,
  domain: optionalText,
  youtubeChannelUrl: z.url().refine((u) => u.startsWith("https://www.youtube.com/") || u.startsWith("https://youtube.com/"), "must be a YouTube URL").optional(),
  socialLinks: z.array(z.object({ label: z.string().min(1).max(40), url: z.url().startsWith("https://") })).max(8),
  team: z.array(teamMember).max(20),
  legalNoticesApproved: z.boolean(),
  legalNoticesEffectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type BusinessConfig = z.infer<typeof schema>;

function parseJson(value: string | undefined): unknown {
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

function blankToUndefined(v: string | undefined) {
  return v && v.trim() !== "" ? v.trim() : undefined;
}

let cached: { config: BusinessConfig; errors: string[] } | null = null;

export function businessConfig(): { config: BusinessConfig; errors: string[] } {
  if (cached) return cached;
  const raw = {
    legalName: blankToUndefined(process.env.BUSINESS_LEGAL_NAME),
    contactEmail: blankToUndefined(process.env.BUSINESS_CONTACT_EMAIL),
    mailingAddress: blankToUndefined(process.env.BUSINESS_MAILING_ADDRESS),
    domain: blankToUndefined(process.env.BUSINESS_DOMAIN),
    youtubeChannelUrl: blankToUndefined(process.env.YOUTUBE_CHANNEL_URL),
    socialLinks: parseJson(process.env.SOCIAL_LINKS_JSON),
    team: parseJson(process.env.TEAM_JSON),
    legalNoticesApproved: process.env.LEGAL_NOTICES_APPROVED === "true",
    legalNoticesEffectiveDate: blankToUndefined(process.env.LEGAL_NOTICES_EFFECTIVE_DATE),
  };
  const parsed = schema.safeParse(raw);
  if (parsed.success) {
    cached = { config: parsed.data, errors: [] };
  } else {
    // Drop invalid fields rather than display unvalidated facts.
    const errors = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
    const cleaned = Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k, bad.has(k) ? (Array.isArray(v) ? [] : k === "legalNoticesApproved" ? false : undefined) : v]),
    );
    cached = { config: schema.parse(cleaned), errors };
  }
  return cached;
}

export function missingBusinessFacts(): string[] {
  const { config } = businessConfig();
  const missing: string[] = [];
  if (!config.legalName) missing.push("BUSINESS_LEGAL_NAME (operator legal entity name)");
  if (!config.contactEmail) missing.push("BUSINESS_CONTACT_EMAIL (public contact address)");
  if (!config.mailingAddress) missing.push("BUSINESS_MAILING_ADDRESS (postal address; required in commercial email)");
  if (!config.domain) missing.push("BUSINESS_DOMAIN (production domain)");
  if (!config.youtubeChannelUrl) missing.push("YOUTUBE_CHANNEL_URL");
  if (!config.legalNoticesApproved) missing.push("LEGAL_NOTICES_APPROVED (privacy/terms/disclosures reviewed by counsel)");
  return missing;
}
