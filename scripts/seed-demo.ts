/**
 * LOCAL / STAGING DEMONSTRATION FIXTURES. Refuses to run against production.
 *
 *   pnpm db:seed:demo
 *
 * Creates three clearly labeled demo staff accounts (owner, editor, reviewer)
 * with TOTP MFA, imports the starter guides, flags them as demo fixtures, and
 * pushes them through the REAL workflow (submit → review → publish) using each
 * demo user's own MFA-verified session. Also creates a demo episode and a demo
 * sponsor/campaign/placement. Every fixture is flagged is_demo and labeled
 * "Demo fixture" on the site; demo items are hidden when APP_ENV=production.
 *
 * Demo credentials are written to .demo-staff.json (gitignored), never committed.
 * Calculator assumption snapshots are NOT approved here — that requires a real reviewer.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import pg from "pg";
import * as OTPAuth from "otpauth";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";
import { anonClient, need, serviceClient } from "./lib/clients";
import { loadStarter } from "./import-starter-content";

const APP_ENV = process.env.APP_ENV ?? "local";
const url = need("NEXT_PUBLIC_SUPABASE_URL");
if (APP_ENV === "production") {
  console.error("Refusing to seed demo fixtures with APP_ENV=production.");
  process.exit(1);
}
if (!/127\.0\.0\.1|localhost/.test(url) && !process.argv.includes("--allow-staging")) {
  console.error("Refusing to seed a non-local project without --allow-staging.");
  process.exit(1);
}

type DemoUser = { key: string; email: string; password: string; name: string; role: "owner" | "editor" | "reviewer"; totpSecret?: string; userId?: string };
const FILE = ".demo-staff.json";
const users: DemoUser[] = existsSync(FILE)
  ? JSON.parse(readFileSync(FILE, "utf8"))
  : [
      { key: "owner", email: "demo-owner@example.test", name: "Demo Owner (fixture)", role: "owner" },
      { key: "editor", email: "demo-editor@example.test", name: "Demo Editor (fixture)", role: "editor" },
      { key: "reviewer", email: "demo-reviewer@example.test", name: "Demo Reviewer (fixture — not a real person)", role: "reviewer" },
    ].map((u) => ({ ...u, role: u.role as DemoUser["role"], password: `Demo-${randomBytes(9).toString("base64url")}-1a` }));

const admin = serviceClient();
const pool = new pg.Pool({ connectionString: need("DATABASE_URL") });

export function totp(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
}

async function ensureUser(u: DemoUser) {
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 200 });
  let id = list?.users.find((x) => x.email === u.email)?.id;
  if (!id) {
    const { data, error } = await admin.auth.admin.createUser({ email: u.email, password: u.password, email_confirm: true });
    if (error) throw error;
    id = data.user.id;
  } else {
    await admin.auth.admin.updateUserById(id, { password: u.password, ban_duration: "none" });
  }
  u.userId = id;
  await pool.query(
    `insert into public.staff_members (user_id, email, display_name, role, can_publish, can_review, review_qualification, review_qualification_verified_at, active)
     values ($1,$2,$3,$4,$5,$6,$7,$8,true)
     on conflict (user_id) do update set display_name = excluded.display_name, role = excluded.role, can_publish = excluded.can_publish,
       can_review = excluded.can_review, review_qualification = excluded.review_qualification,
       review_qualification_verified_at = excluded.review_qualification_verified_at, active = true, revoked_at = null, revoked_by = null`,
    [
      id, u.email, u.name, u.role,
      u.role !== "reviewer",
      u.role === "reviewer",
      u.role === "reviewer" ? "DEMO FIXTURE — no real qualification; local review of the interface only" : null,
      u.role === "reviewer" ? new Date().toISOString() : null,
    ],
  );
}

export async function signInWithMfa(u: DemoUser) {
  const client = createClient<Database>(url, need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw error;
  const { data: factors } = await client.auth.mfa.listFactors();
  let factor = factors?.totp.find((f) => f.status === "verified");
  if (!factor || !u.totpSecret) {
    for (const f of factors?.all ?? []) await client.auth.mfa.unenroll({ factorId: f.id }).catch(() => undefined);
    // Unenrolling a verified factor needs aal2; for a fresh fixture there is none.
    const { data, error: e2 } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "demo" });
    if (e2) throw e2;
    u.totpSecret = data.totp.secret;
    factor = { id: data.id } as typeof factor;
  }
  const { error: e3 } = await client.auth.mfa.challengeAndVerify({ factorId: factor!.id, code: totp(u.totpSecret!) });
  if (e3) throw e3;
  return client;
}

async function main() {
  for (const u of users) await ensureUser(u);
  const [owner, editor, reviewer] = await Promise.all(users.map((u) => signInWithMfa(u)));
  writeFileSync(FILE, JSON.stringify(users, null, 2));
  console.log(`✓ demo staff ready (credentials in ${FILE})`);

  // Starter guides → flagged demo → submitted (editor) → approved (reviewer) → published (owner).
  for (const g of await loadStarter()) {
    const { sources, slug, ...fields } = g;
    const { data: id, error } = await admin.rpc("system_import_draft", { p_kind: "article", p_slug: slug, p_fields: fields, p_sources: sources, p_is_demo: true });
    if (error) throw error;
    await pool.query("update public.content_items set is_demo = true where id = $1", [id]);
    await publishFlow(id, editor!, reviewer!, owner!);
    console.log(`✓ demo-published guide ${slug}`);
  }

  // Demo episode
  const { data: existing } = await owner!.from("content_items").select("id").eq("kind", "video").eq("slug", "demo-episode-what-is-escrow").maybeSingle();
  let videoId = existing?.id;
  if (!videoId) {
    const { data, error } = await editor!.rpc("content_create", {
      p_kind: "video",
      p_slug: "demo-episode-what-is-escrow",
      p_fields: {
        title: "Demo episode: Why did my payment go up?",
        summary: "DEMO FIXTURE. Placeholder episode used to review the video page layout locally.",
        body_markdown: "Episode notes for the demo fixture. See [why escrow payments can change](/learn/why-escrow-payments-can-change).",
        topic: "escrow",
        author_name: "Demo Editor (fixture)",
        related_tool: "mortgage-payment",
        related_slugs: ["why-escrow-payments-can-change"],
        youtube_id: "DEMOvideo01",
        chapters: [{ seconds: 0, title: "Cold open" }, { seconds: 45, title: "What escrow is" }, { seconds: 190, title: "The annual analysis" }, { seconds: 330, title: "What you can do" }],
        transcript: "[Demo fixture transcript]\n\nHOST: Your rate is fixed. So why did the payment go up? Let's talk escrow.\n\nHOST: Each month part of your payment goes into an account that pays property taxes and insurance...",
        sponsorship_disclosure: null,
      },
      p_sources: [],
    });
    if (error) throw error;
    videoId = data.id;
  }
  await pool.query("update public.content_items set is_demo = true where id = $1", [videoId]);
  await publishFlow(videoId!, editor!, reviewer!, owner!);
  console.log("✓ demo-published episode");

  // Demo sponsor → campaign → creative → placements (owner)
  const { data: sp } = await owner!.from("sponsors").select("id").eq("display_name", "Demo Sponsor (fixture)").maybeSingle();
  let sponsorId = sp?.id;
  if (!sponsorId) {
    const { data, error } = await owner!.from("sponsors").insert({ legal_name: "Demo Sponsor Fixture LLC (not a real company)", display_name: "Demo Sponsor (fixture)", website: "https://example.com" }).select("id").single();
    if (error) throw error;
    sponsorId = data.id;
  }
  await pool.query("update public.sponsors set is_demo = true where id = $1", [sponsorId]);
  await owner!.rpc("sponsor_set_verification", { p_id: sponsorId!, p_verified: true, p_notes: "Local demo fixture — no real verification performed." });
  const { data: camp } = await owner!.from("campaigns").select("id").eq("sponsor_id", sponsorId!).maybeSingle();
  let campaignId = camp?.id;
  if (!campaignId) {
    const start = new Date(Date.now() - 864e5).toISOString();
    const end = new Date(Date.now() + 90 * 864e5).toISOString();
    const { data, error } = await owner!.from("campaigns").insert({
      sponsor_id: sponsorId!, name: "Demo fixture campaign", fixed_fee_cents: 0,
      pricing_basis: "Demo fixture — no real agreement or fee.", deliverables: "One labeled placement on the homepage and guide pages (demo).",
      starts_at: start, ends_at: end,
    }).select("id").single();
    if (error) throw error;
    campaignId = data.id;
    const { data: cr, error: e2 } = await owner!.from("creative_revisions").insert({
      campaign_id: campaignId, version: 1, label_type: "sponsored_by", headline: "Demo sponsor message",
      body: "This is placeholder creative used to review the sponsor unit locally. It is not an offer.", destination_url: "https://example.com/",
      disclosure_text: "Demo fixture. Not a real advertisement.",
    }).select("id").single();
    if (e2) throw e2;
    await owner!.rpc("creative_decide", { p_id: cr.id, p_decision: "approved", p_notes: "Demo fixture" });
    for (const slot of ["home_feature", "guide_inline"]) {
      const { error: e3 } = await owner!.from("placements").insert({ campaign_id: campaignId, slot_key: slot, creative_revision_id: cr.id, starts_at: start, ends_at: end });
      if (e3) throw e3;
    }
    await owner!.rpc("campaign_set_status", { p_id: campaignId, p_status: "approved", p_reason: "" });
  }
  await pool.query("update public.campaigns set is_demo = true where id = $1", [campaignId]);
  console.log("✓ demo sponsor placement live (labeled as a demo fixture)");
  await pool.end();
}

async function publishFlow(id: string, editor: ReturnType<typeof anonClient>, reviewer: ReturnType<typeof anonClient>, owner: ReturnType<typeof anonClient>) {
  const { data: item } = await owner.from("content_items").select("status, current_revision_id").eq("id", id).single();
  if (!item || item.status === "published") return;
  const rev = item.current_revision_id!;
  if (item.status === "draft") {
    const { error } = await editor.rpc("content_submit", { p_content_id: id, p_revision_id: rev });
    if (error) throw error;
  }
  if (item.status !== "reviewed") {
    const due = new Date(Date.now() + 180 * 864e5).toISOString().slice(0, 10);
    const { error } = await reviewer.rpc("content_review", { p_revision_id: rev, p_decision: "approved", p_notes: "DEMO FIXTURE — not a real review", p_next_review_due: due });
    if (error) throw error;
  }
  const { error } = await owner.rpc("content_publish", { p_content_id: id, p_revision_id: rev });
  if (error) throw error;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(async (e) => {
    console.error("Demo seed failed:", e?.message ?? e);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
}
