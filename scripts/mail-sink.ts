/** Show messages captured by the local mail sink (EMAIL_PROVIDER=sink). pnpm mail:sink [--n 5] */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { arg } from "./lib/clients";

const dir = path.resolve(process.env.MAIL_SINK_DIR ?? ".mail-sink");
const n = Number(arg("n") ?? 5);
const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith(".json")).sort().slice(-n);
if (!files.length) console.log(`No messages in ${dir}.`);
for (const f of files) {
  const m = JSON.parse(await readFile(path.join(dir, f), "utf8"));
  console.log(`\n— ${m.sentAt}  to: ${m.to}\n  subject: ${m.subject}`);
  for (const link of (m.text as string).match(/https?:\/\/\S+/g) ?? []) console.log(`  link: ${link}`);
}
