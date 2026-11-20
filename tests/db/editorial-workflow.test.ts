import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, articleFields, pool, staffUser, uniq, type TestUser } from "./helpers";

let editor: TestUser;
let editor2: TestUser;
let reviewer: TestUser;
let publisher: TestUser;
const due = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10);

beforeAll(async () => {
  [editor, editor2, reviewer, publisher] = await Promise.all([
    staffUser("editor"),
    staffUser("editor"),
    staffUser("reviewer", { review: true }),
    staffUser("owner", { publish: true }),
  ]);
});
afterAll(() => pool.end());

async function draft(title = "Original title") {
  const slug = `wf-${uniq()}`;
  const { data, error } = await editor.client.rpc("content_create", { p_kind: "article", p_slug: slug, p_fields: articleFields(title), p_sources: [{ title: "Primary source", publisher: "Agency", url: "https://example.gov/rule", accessed_on: "2026-11-01" }] });
  if (error) throw error;
  return { id: data.id, rev: data.current_revision_id!, slug };
}

async function approveAndPublish(id: string, rev: string) {
  expect((await editor.client.rpc("content_submit", { p_content_id: id, p_revision_id: rev })).error).toBeNull();
  expect((await reviewer.client.rpc("content_review", { p_revision_id: rev, p_decision: "approved", p_notes: "ok", p_next_review_due: due })).error).toBeNull();
  const pub = await publisher.client.rpc("content_publish", { p_content_id: id, p_revision_id: rev });
  expect(pub.error).toBeNull();
}

describe("editorial workflow", () => {
  it("draft → submitted → reviewed → published, with an atomic snapshot and audit trail", async () => {
    const { id, rev, slug } = await draft();
    expect((await anon().from("published_content").select("slug").eq("slug", slug)).data).toHaveLength(0);
    await approveAndPublish(id, rev);
    const live = (await anon().from("published_content").select("*").eq("slug", slug).single()).data!;
    expect(live.revision_id).toBe(rev);
    expect(live.reviewer_name).toBe("Test reviewer");
    expect(live.sources).toEqual([{ title: "Primary source", publisher: "Agency", url: "https://example.gov/rule", accessed_on: "2026-11-01" }]);
    const { rows } = await pool.query("select action from public.audit_events where target_id = $1 order by id", [id]);
    expect(rows.map((r) => r.action)).toEqual(["content.created", "content.submitted", "content.reviewed", "content.published"]);
  });

  it("drafts never appear in public search", async () => {
    const marker = `zebracorn${uniq()}`;
    await draft(`Secret ${marker}`);
    const { data } = await anon().rpc("search_published_content", { p_query: marker });
    expect(data).toHaveLength(0);
  });

  it("editing published content leaves the live snapshot unchanged until the new revision is published", async () => {
    const { id, rev, slug } = await draft("Live title");
    await approveAndPublish(id, rev);
    const r2 = await editor.client.rpc("content_save_revision", { p_content_id: id, p_base_revision_id: rev, p_fields: articleFields("Edited title"), p_sources: [] });
    expect(r2.error).toBeNull();
    const live = (await anon().from("published_content").select("title, revision_id").eq("slug", slug).single()).data!;
    expect(live).toEqual({ title: "Live title", revision_id: rev });
    const s = (await pool.query("select status from public.content_items where id = $1", [id])).rows[0];
    expect(s.status).toBe("draft");
  });

  it("publication requires approval of the EXACT current revision", async () => {
    const { id, rev } = await draft();
    await editor.client.rpc("content_submit", { p_content_id: id, p_revision_id: rev });
    await reviewer.client.rpc("content_review", { p_revision_id: rev, p_decision: "approved", p_notes: "", p_next_review_due: due });
    // Editor sneaks in a change after approval:
    const r2 = await editor.client.rpc("content_save_revision", { p_content_id: id, p_base_revision_id: rev, p_fields: articleFields("Sneaky"), p_sources: [] });
    expect(r2.error).toBeNull();
    // Publishing the approved-but-stale revision fails; publishing the new unapproved one fails.
    expect((await publisher.client.rpc("content_publish", { p_content_id: id, p_revision_id: rev })).error?.code).toBe("HM409");
    expect((await publisher.client.rpc("content_publish", { p_content_id: id, p_revision_id: r2.data!.id })).error?.code).toBe("HM422");
  });

  it("reviewers cannot approve their own revision; non-reviewers cannot review; non-publishers cannot publish", async () => {
    const own = await reviewer.client.rpc("content_create", { p_kind: "article", p_slug: `own-${uniq()}`, p_fields: articleFields(), p_sources: [] });
    expect(own.error?.code).toBe("42501"); // reviewers can't author
    const { id, rev } = await draft();
    await editor.client.rpc("content_submit", { p_content_id: id, p_revision_id: rev });
    expect((await editor2.client.rpc("content_review", { p_revision_id: rev, p_decision: "approved", p_notes: "", p_next_review_due: due })).error?.code).toBe("42501");
    await reviewer.client.rpc("content_review", { p_revision_id: rev, p_decision: "approved", p_notes: "", p_next_review_due: due });
    expect((await editor.client.rpc("content_publish", { p_content_id: id, p_revision_id: rev })).error?.code).toBe("42501");
  });

  it("an author who is also a reviewer still cannot approve their own revision", async () => {
    const both = await staffUser("owner", { review: true, publish: true });
    const { data } = await both.client.rpc("content_create", { p_kind: "article", p_slug: `self-${uniq()}`, p_fields: articleFields(), p_sources: [] });
    await both.client.rpc("content_submit", { p_content_id: data!.id, p_revision_id: data!.current_revision_id! });
    const r = await both.client.rpc("content_review", { p_revision_id: data!.current_revision_id!, p_decision: "approved", p_notes: "", p_next_review_due: due });
    expect(r.error?.code).toBe("42501");
  });

  it("concurrent edits of the same revision produce an edit conflict", async () => {
    const { id, rev } = await draft();
    const [a, b] = await Promise.all([
      editor.client.rpc("content_save_revision", { p_content_id: id, p_base_revision_id: rev, p_fields: articleFields("A"), p_sources: [] }),
      editor2.client.rpc("content_save_revision", { p_content_id: id, p_base_revision_id: rev, p_fields: articleFields("B"), p_sources: [] }),
    ]);
    const codes = [a.error?.code ?? "ok", b.error?.code ?? "ok"].sort();
    expect(codes).toEqual(["HM409", "ok"]);
  });

  it("published snapshots, revisions, and decisions can't be modified through ordinary CRUD", async () => {
    const { id, rev, slug } = await draft();
    await approveAndPublish(id, rev);
    const c = publisher.client;
    expect((await c.from("published_content").update({ title: "Hacked" }).eq("slug", slug).select()).data ?? []).toHaveLength(0);
    expect((await c.from("published_content").insert({ content_id: id } as never)).error).not.toBeNull();
    expect((await c.from("content_revisions").update({ title: "Hacked" }).eq("id", rev).select()).data ?? []).toHaveLength(0);
    expect((await c.from("content_items").update({ status: "published" }).eq("id", id).select()).data ?? []).toHaveLength(0);
    expect((await c.from("review_decisions").insert({ content_id: id, revision_id: rev, reviewer_id: publisher.id, reviewer_name: "x", reviewer_qualification: "x", decision: "approved" } as never)).error).not.toBeNull();
    await expect(pool.query("update public.content_revisions set title = 'x' where id = $1", [rev])).rejects.toThrow(/append-only/);
    expect((await anon().from("published_content").select("title").eq("slug", slug).single()).data!.title).toBe("Original title");
  });

  it("unpublishing removes the page from public reads and search immediately", async () => {
    const marker = `quokka${uniq()}`;
    const { id, rev, slug } = await draft(`Title ${marker}`);
    await approveAndPublish(id, rev);
    expect((await anon().rpc("search_published_content", { p_query: marker })).data).toHaveLength(1);
    expect((await publisher.client.rpc("content_unpublish", { p_content_id: id, p_reason: "test" })).error).toBeNull();
    expect((await anon().from("published_content").select("slug").eq("slug", slug)).data).toHaveLength(0);
    expect((await anon().rpc("search_published_content", { p_query: marker })).data).toHaveLength(0);
  });

  it("corrections are appended with a note; reviewed dates come only from real reviews", async () => {
    const { id, rev, slug } = await draft();
    await approveAndPublish(id, rev);
    const first = (await anon().from("published_content").select("reviewed_at").eq("slug", slug).single()).data!;
    const r2 = await editor.client.rpc("content_save_revision", { p_content_id: id, p_base_revision_id: rev, p_fields: { ...articleFields(), is_correction: true, correction_note: "Fixed a figure." }, p_sources: [] });
    await approveAndPublish(id, r2.data!.id);
    const after = (await anon().from("published_content").select("corrections, reviewed_at").eq("slug", slug).single()).data!;
    expect((after.corrections as { note: string }[])[0]!.note).toBe("Fixed a figure.");
    expect(new Date(after.reviewed_at!).getTime()).toBeGreaterThan(new Date(first.reviewed_at!).getTime());
  });

  it("assumption snapshots: author can't approve their own version; anon sees only approved", async () => {
    const values = (await pool.query("select values from public.calculator_assumption_versions order by created_at limit 1")).rows[0].values;
    const label = `t-${uniq()}`;
    const { data } = await editor.client.rpc("assumptions_create", { p_label: label, p_values: values, p_rationale: "Automated test version." });
    expect((await anon().from("calculator_assumption_versions").select("id").eq("version_label", label)).data).toHaveLength(0);
    const both = await staffUser("owner", { review: true });
    const own = await both.client.rpc("assumptions_create", { p_label: `own-${uniq()}`, p_values: values, p_rationale: "Self-approval attempt." });
    expect((await both.client.rpc("assumptions_decide", { p_id: own.data!.id, p_approve: true, p_notes: "" })).error?.code).toBe("42501");
    expect((await editor.client.rpc("assumptions_decide", { p_id: data!.id, p_approve: true, p_notes: "" })).error?.code).toBe("42501");
    await expect(pool.query(`update public.calculator_assumption_versions set values = '{}'::jsonb where id = $1`, [data!.id])).rejects.toThrow(/immutable/);
  });
});
