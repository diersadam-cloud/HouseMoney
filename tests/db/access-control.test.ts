import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, articleFields, createUser, pool, service, signIn, staffUser, addStaff, uniq, type TestUser } from "./helpers";

const PRIVATE_TABLES = [
  "staff_members", "content_items", "content_revisions", "source_references", "review_decisions",
  "newsletter_subscribers", "consent_events", "subscription_tokens", "suppression_records", "email_outbox",
  "advertiser_inquiries", "audit_events", "sponsors", "campaigns", "creative_revisions", "placements",
  "campaign_documents", "media_assets", "rate_limit_hits", "aggregate_analytics",
] as const;

let editor: TestUser;
let owner: TestUser;

beforeAll(async () => {
  editor = await staffUser("editor", { publish: false });
  owner = await staffUser("owner", { publish: true });
  // Ensure private tables are non-empty so "no rows" really means "denied".
  await service().rpc("system_submit_inquiry", { p: { company: "Seed Co", contact_name: "Seed", email: "seed@example.test", message: "seed inquiry for access tests", campaign_interests: [] }, p_notify_email: "" });
});
afterAll(async () => {
  await pool.end();
});

describe("anonymous access", () => {
  it("cannot read any private table through the Data API", async () => {
    for (const t of PRIVATE_TABLES) {
      const { data, error } = await anon().from(t).select("*").limit(5);
      // Either a permission error, or zero rows from RLS.
      expect(error !== null || (data ?? []).length === 0, `${t} leaked rows to anon`).toBe(true);
    }
  });

  it("can read only intentionally public data", async () => {
    expect((await anon().from("content_topics").select("slug")).data?.length).toBeGreaterThan(0);
    expect((await anon().from("placement_slots").select("key")).error).toBeNull();
    const { data } = await anon().from("calculator_assumption_versions").select("status");
    expect((data ?? []).every((r) => r.status === "approved")).toBe(true);
  });

  it("cannot write to subscriber, inquiry, consent, outbox, or published tables directly", async () => {
    const a = anon();
    const attempts = [
      a.from("newsletter_subscribers").insert({ email: `x${uniq()}@e.test`, consent_version: "v", source: "home" }),
      a.from("advertiser_inquiries").insert({ company: "x", contact_name: "x", email: "x@e.test", message: "x" }),
      a.from("consent_events").insert({ email_hash: "0".repeat(64), event: "confirmed" }),
      a.from("email_outbox").insert({ kind: "inquiry_notification", to_email: "x@e.test", idempotency_key: uniq() }),
      a.from("suppression_records").delete().neq("email_hash", ""),
    ];
    for (const p of attempts) expect((await p).error, "anon write was allowed").not.toBeNull();
  });

  it("cannot call privileged system functions (rate limits, newsletter, outbox, metrics)", async () => {
    const a = anon();
    const calls = [
      a.rpc("system_rate_limit", { p_bucket: "x", p_limit: 1, p_window_seconds: 60 }),
      a.rpc("system_newsletter_unsubscribe_email", { p_email: "victim@example.test" }),
      a.rpc("system_outbox_claim", { p_worker: "x", p_limit: 5 }),
      a.rpc("system_record_metric", { p_metric: "content_view", p_dimension: "article:x" }),
      a.rpc("system_import_draft", { p_kind: "article", p_slug: "x", p_fields: {}, p_sources: [] }),
      a.rpc("system_retention_sweep"),
      a.rpc("subscribers_export"),
    ];
    for (const c of calls) expect((await c).error).not.toBeNull();
  });

  it("cannot upload to storage buckets", async () => {
    const r1 = await anon().storage.from("public-media").upload(`content/${uniq()}.png`, new Uint8Array([137, 80, 78, 71]), { contentType: "image/png" });
    const r2 = await anon().storage.from("private-files").upload(`campaigns/${uniq()}.pdf`, new Uint8Array([37, 80, 68, 70]), { contentType: "application/pdf" });
    expect(r1.error).not.toBeNull();
    expect(r2.error).not.toBeNull();
  });
});

describe("authenticated non-staff and pre-MFA staff", () => {
  it("a signed-in user who is not staff cannot read drafts or call workflow functions", async () => {
    const u = await createUser("outsider");
    const c = await signIn(u);
    expect((await c.from("content_items").select("id")).data ?? []).toHaveLength(0);
    expect((await c.from("advertiser_inquiries").select("id")).data ?? []).toHaveLength(0);
    expect((await c.rpc("content_create", { p_kind: "article", p_slug: `x-${uniq()}`, p_fields: articleFields(), p_sources: [] })).error?.code).toBe("42501");
  });

  it("staff who have not completed MFA (aal1) get no privileged data or operations", async () => {
    const u = await createUser("nomfa");
    await addStaff(u, "owner", { publish: true });
    const c = await signIn(u);
    expect((await c.from("content_items").select("id")).data ?? []).toHaveLength(0);
    expect((await c.from("advertiser_inquiries").select("id")).data ?? []).toHaveLength(0);
    expect((await c.from("audit_events").select("id")).data ?? []).toHaveLength(0);
    expect((await c.rpc("content_create", { p_kind: "article", p_slug: `x-${uniq()}`, p_fields: articleFields(), p_sources: [] })).error?.code).toBe("42501");
    expect((await c.rpc("my_permissions")).data).toEqual([]);
    // Can still see its own membership row (needed to route to the MFA screen).
    expect((await c.from("staff_members").select("user_id")).data).toHaveLength(1);
  });
});

describe("role and permission boundaries", () => {
  it("editors cannot grant themselves roles or capabilities", async () => {
    const upd = await editor.client.from("staff_members").update({ role: "owner", can_publish: true }).eq("user_id", editor.id).select();
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
    const rpc = await editor.client.rpc("staff_upsert_member", { p_user_id: editor.id, p_email: editor.email, p_display_name: "x", p_role: "owner", p_can_publish: true, p_can_review: true, p_review_qualification: "self-granted" });
    expect(rpc.error?.code).toBe("42501");
    const { rows } = await pool.query("select role, can_publish, can_review from public.staff_members where user_id = $1", [editor.id]);
    expect(rows[0]).toEqual({ role: "editor", can_publish: false, can_review: false });
  });

  it("owner role alone does not grant review authority", async () => {
    const { data } = await owner.client.rpc("my_permissions");
    expect(data).toContain("staff.manage");
    expect(data).not.toContain("content.review");
  });

  it("reviewer capability requires a verified qualification (database constraint)", async () => {
    const u = await createUser("unqualified");
    await expect(
      pool.query("insert into public.staff_members (user_id, email, display_name, role, can_review) values ($1, $2, 'x', 'reviewer', true)", [u.id, u.email]),
    ).rejects.toThrow(/staff_review_requires_verified_qualification/);
  });

  it("staff cannot insert pre-approved sponsorship records or spoof authorship", async () => {
    const r = await owner.client.from("sponsors").insert({ legal_name: "X", display_name: "X", verification_status: "verified" } as never);
    expect(r.error).not.toBeNull();
    const r2 = await owner.client.from("audit_events").insert({ action: "fake", target_type: "x" } as never);
    expect(r2.error).not.toBeNull();
  });

  it("editors can't read subscriber records or the audit log", async () => {
    expect((await editor.client.from("newsletter_subscribers").select("id")).data ?? []).toHaveLength(0);
    expect((await editor.client.from("audit_events").select("id")).data ?? []).toHaveLength(0);
    expect((await editor.client.rpc("subscribers_export")).error?.code).toBe("42501");
  });
});

describe("revocation", () => {
  it("a revoked staff member loses access immediately, even with a still-valid token", async () => {
    const u = await staffUser("editor");
    expect((await u.client.from("content_items").select("id").limit(1)).error).toBeNull();
    const before = await u.client.rpc("my_permissions");
    expect(before.data).toContain("content.edit");
    await pool.query("update public.staff_members set active = false, revoked_at = now() where user_id = $1", [u.id]);
    // Same client, same unexpired access token:
    const { data: claims } = await u.client.auth.getClaims();
    expect(claims?.claims.aal).toBe("aal2");
    expect((await u.client.rpc("my_permissions")).data).toEqual([]);
    expect((await u.client.from("content_items").select("id")).data ?? []).toHaveLength(0);
    expect((await u.client.rpc("content_create", { p_kind: "article", p_slug: `r-${uniq()}`, p_fields: articleFields(), p_sources: [] })).error?.code).toBe("42501");
  });

  it("a banned (revoked) account cannot refresh its session or sign in again", async () => {
    const u = await staffUser("editor");
    await service().auth.admin.updateUserById(u.id, { ban_duration: "876000h" });
    const refreshed = await u.client.auth.refreshSession();
    expect(refreshed.error).not.toBeNull();
    const again = await anon().auth.signInWithPassword({ email: u.email, password: u.password });
    expect(again.error).not.toBeNull();
  });
});

describe("audit log", () => {
  it("is append-only for application roles, including the service role", async () => {
    const svc = service();
    const { data: row } = await svc.from("audit_events").select("id").limit(1).single();
    expect(row).toBeTruthy();
    expect((await svc.from("audit_events").update({ action: "tampered" }).eq("id", row!.id)).error).not.toBeNull();
    expect((await svc.from("audit_events").delete().eq("id", row!.id)).error).not.toBeNull();
    await expect(pool.query("update public.audit_events set action = 'x' where id = $1", [row!.id])).rejects.toThrow(/append-only/);
  });
});
