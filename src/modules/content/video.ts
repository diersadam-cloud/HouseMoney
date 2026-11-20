import { z } from "zod";

export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export const chapterSchema = z.object({
  seconds: z.number().int().min(0).max(36000),
  title: z.string().min(1).max(120),
});
export const chaptersSchema = z.array(chapterSchema).max(60);
export type Chapter = z.infer<typeof chapterSchema>;

export function parseChapters(value: unknown): Chapter[] {
  const r = chaptersSchema.safeParse(value);
  return r.success ? [...r.data].sort((a, b) => a.seconds - b.seconds) : [];
}

/** Parse "0:00 Intro" lines (as in YouTube descriptions) into chapters. */
export function parseChapterText(text: string): { chapters: Chapter[]; errors: string[] } {
  const chapters: Chapter[] = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const m = line.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+(.{1,120})$/);
      if (!m) {
        errors.push(`Line ${i + 1}: use "m:ss Title" or "h:mm:ss Title".`);
        return;
      }
      const seconds = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      chapters.push({ seconds, title: m[4]!.trim() });
    });
  return { chapters, errors };
}

export function formatTimestamp(total: number) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Accepts a raw ID or a YouTube URL and returns a validated ID or null. */
export function extractYouTubeId(input: string): string | null {
  const s = input.trim();
  if (YOUTUBE_ID.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "m.youtube.com") {
      id = u.searchParams.get("v") ?? (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] ?? null);
    }
    return id && YOUTUBE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
