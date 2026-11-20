/**
 * Import the starter guides in content/starter as DRAFTS (never reviewed or
 * published). Idempotent: existing slugs are left untouched.
 *   pnpm content:import-starter
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { serviceClient } from "./lib/clients";

type Starter = {
  slug: string;
  title: string;
  summary: string;
  topic: string;
  author_name: string;
  related_tool: string | null;
  related_slugs: string[];
  review_items: string;
  sources: { title: string; publisher: string | null; url: string; accessed_on: string | null }[];
};

export async function loadStarter(): Promise<Array<Starter & { body_markdown: string }>> {
  const dir = path.resolve("content/starter");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  return Promise.all(
    files.map(async (f) => {
      const raw = await readFile(path.join(dir, f), "utf8");
      const m = raw.match(/^```json\n([\s\S]*?)\n```\n([\s\S]*)$/);
      if (!m) throw new Error(`${f}: expected a leading \`\`\`json metadata block`);
      return { ...(JSON.parse(m[1]!) as Starter), body_markdown: m[2]!.trim() };
    }),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const db = serviceClient();
  for (const g of await loadStarter()) {
    const { sources, slug, ...fields } = g;
    const { data, error } = await db.rpc("system_import_draft", { p_kind: "article", p_slug: slug, p_fields: fields, p_sources: sources, p_is_demo: false });
    if (error) {
      console.error(`✗ ${slug}: ${error.message}`);
      process.exitCode = 1;
    } else console.log(`✓ ${slug} (draft ${data})`);
  }
}
