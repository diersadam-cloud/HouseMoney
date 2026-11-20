import { z } from "zod";

export type SourceInput = { title: string; publisher: string | null; url: string; accessed_on: string | null };

const urlOk = z.url({ protocol: /^https$/ });

/**
 * Sources are edited as one per line: "Title | Publisher | https://url | YYYY-MM-DD".
 * Publisher and date are optional. Only https URLs are accepted.
 */
export function parseSources(text: string): { sources: SourceInput[]; errors: string[] } {
  const sources: SourceInput[] = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const parts = line.split("|").map((p) => p.trim());
      const url = parts.find((p) => /^https?:\/\//i.test(p));
      const date = parts.find((p) => /^\d{4}-\d{2}-\d{2}$/.test(p)) ?? null;
      const rest = parts.filter((p) => p !== url && p !== date && p !== "");
      if (!url || !urlOk.safeParse(url).success) {
        errors.push(`Source line ${i + 1} needs a valid https:// link.`);
        return;
      }
      if (!rest[0]) {
        errors.push(`Source line ${i + 1} needs a title.`);
        return;
      }
      sources.push({ title: rest[0].slice(0, 300), publisher: rest[1]?.slice(0, 200) ?? null, url, accessed_on: date });
    });
  if (sources.length > 50) errors.push("Use at most 50 sources.");
  return { sources, errors };
}

export function formatSources(list: { title: string; publisher: string | null; url: string; accessed_on: string | null }[]) {
  return list.map((s) => [s.title, s.publisher ?? "", s.url, s.accessed_on ?? ""].filter(Boolean).join(" | ")).join("\n");
}
