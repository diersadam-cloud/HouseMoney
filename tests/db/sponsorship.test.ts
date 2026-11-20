import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anon, pool, service, staffUser, uniq, type TestUser } from "./helpers";

let owner: TestUser;
let editor: TestUser;
afterAll(() => pool.end());
beforeAll(async () => {
  owner = await staffUser("owner", { publish: true });
  editor = await staffUser("editor");
});

const slot = "tools_directory";
async function liveCampaign(opts: { verify?: boolean; approve?: boolean; approveCreative?: boolean } = {}) {
  const c = owner.client;
  const name = `Sponsor ${uniq()}`;
  const { data: s } = await c.from("sponsors").insert({ legal_name: `${name} LLC`, display_name: name }).select("id").single();
  if (opts.verify !== false) await c.rpc("sponsor_set_verification", { p_id: s!.id, p_verified: true, p_notes: "Verified for automated test." });
  const start = new Date(Date.now() - 3600e3).toISOString();
  const end = new Date(Date.now() + 86400e3).toISOString();
  const { data: camp, error } = await c.from("campaigns").insert({ sponsor_id: s!.id, name: "Test campaign", fixed_fee_cents: 250000, pricing_basis: "Fixed fee for one labeled placement.", deliverables: "One placement", starts_at: start, ends_at: end }).select("id").single();
  if (error) throw error;
  const { data: cr } = await c.from("creative_revisions").insert({ campaign_id: camp!.id, version: 1, label_type: "sponsored_by", headline: `Headline ${name}`, body: "Body", destination_url: "https://example.com/landing" }).select("id").single();
  if (opts.approveCreative !== false) await c.rpc("creative_decide", { p_id: cr!.id, p_decision: "approved", p_notes: "" });
  const { data: p } = await c.from("placements").insert({ campaign_id: camp!.id, slot_key: slot, creative_revision_id: cr!.id, starts_at: start, ends_at: end }).select("id").single();
  if (opts.approve !== false) {
    const r = await c.rpc("campaign_set_status", { p_id: camp!.id, p_status: "approved", p_reason: "" });
    if (opts.verify !== false && r.error) throw r.error;
  }
  return { sponsorId: s!.id, campaignId: camp!.id, creativeId: cr!.id, placementId: p!.id, name };
}

async function liveFor(placementId: string) {
  const { data } = await anon().rpc("get_live_placement", { p_slot: slot });
  return (data ?? []).find((d) => d.placement_id === placementId);
}

describe("sponsored placements", () => {
  it("render publicly only with verified sponsor, approved campaign and creative, inside the window", async () => {
    const ok = await liveCampaign();
    const live = await liveFor(ok.placementId);
    expect(live?.sponsor_name).toBe(ok.name);
    expect(live?.label_type).toBe("sponsored_by");
    // The public function exposes display fields only — no fee, contract, or destination URL.
    expect(Object.keys(live!).sort()).toEqual(["body", "disclosure_text", "headline", "image_alt", "image_path", "is_demo", "label_type", "placement_id", "sponsor_name"]);
  });

  it("campaign approval is refused for an unverified sponsor", async () => {
    const x = await liveCampaign({ verify: false });
    const r = await owner.client.rpc("campaign_set_status", { p_id: x.campaignId, p_status: "approved", p_reason: "" });
    expect(r.error?.code).toBe("HM422");
  });

  it("unapproved creative never renders", async () => {
    const x = await liveCampaign({ approveCreative: false });
    const { data } = await anon().rpc("get_live_placement", { p_slot: slot });
    expect((data ?? []).some((d) => d.headline === `Headline ${x.name}`)).toBe(false);
  });

  it("suspension takes effect immediately", async () => {
    const x = await liveCampaign();
    await owner.client.rpc("campaign_set_status", { p_id: x.campaignId, p_status: "suspended", p_reason: "Test suspension" });
    expect(await liveFor(x.placementId)).toBeUndefined();
  });

  it("changing a verified sponsor's identity resets verification", async () => {
    const x = await liveCampaign();
    await owner.client.from("sponsors").update({ display_name: "Renamed Co" }).eq("id", x.sponsorId);
    const { rows } = await pool.query("select verification_status from public.sponsors where id = $1", [x.sponsorId]);
    expect(rows[0].verification_status).toBe("unverified");
    expect(await liveFor(x.placementId)).toBeUndefined();
  });

  it("creative content is immutable after creation", async () => {
    const x = await liveCampaign();
    await expect(pool.query("update public.creative_revisions set headline = 'changed' where id = $1", [x.creativeId])).rejects.toThrow(/immutable/);
  });

  it("editors can view but not manage sponsorships; anon can't read commercial records", async () => {
    const x = await liveCampaign();
    expect((await editor.client.from("campaigns").select("id").eq("id", x.campaignId)).data).toHaveLength(1);
    expect((await editor.client.rpc("campaign_set_status", { p_id: x.campaignId, p_status: "suspended", p_reason: "x" })).error?.code).toBe("42501");
    expect((await anon().from("campaigns").select("fixed_fee_cents")).data ?? []).toHaveLength(0);
  });

  it("disseminated records are retained ≥24 months and legal holds block deletion", async () => {
    const x = await liveCampaign();
    await service().rpc("system_record_metric", { p_metric: "placement_rendered", p_dimension: x.placementId });
    const { rows } = await pool.query("select first_disseminated_at, last_disseminated_at from public.campaigns where id = $1", [x.campaignId]);
    expect(rows[0].first_disseminated_at).not.toBeNull();
    const del = await owner.client.from("campaigns").delete().eq("id", x.campaignId);
    expect(del.error?.message).toMatch(/retention/);
    await owner.client.rpc("campaign_set_legal_hold", { p_id: x.campaignId, p_hold: true, p_reason: "Test hold" });
    await expect(pool.query("delete from public.campaigns where id = $1", [x.campaignId])).rejects.toThrow(/legal hold/);
    await expect(pool.query("update public.campaigns set retention_months = 12 where id = $1", [x.campaignId])).rejects.toThrow(/campaign_retention_minimum/);
  });

  it("only fixed fees are representable (no performance-based pricing columns)", async () => {
    const { rows } = await pool.query("select column_name from information_schema.columns where table_schema='public' and table_name='campaigns'");
    const cols = rows.map((r) => r.column_name);
    expect(cols).toContain("fixed_fee_cents");
    expect(cols.some((c: string) => /per_lead|per_application|per_close|commission|loan_amount|cpa|cpl/.test(c))).toBe(false);
  });
});

describe("storage policies", () => {
  it("editors can't upload creatives or private files; owners can", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect((await editor.client.storage.from("public-media").upload(`creatives/t/${uniq()}.png`, png, { contentType: "image/png" })).error).not.toBeNull();
    expect((await editor.client.storage.from("private-files").upload(`campaigns/t/${uniq()}.png`, png, { contentType: "image/png" })).error).not.toBeNull();
    expect((await editor.client.storage.from("public-media").upload(`content/t/${uniq()}.png`, png, { contentType: "image/png" })).error).toBeNull();
    expect((await owner.client.storage.from("private-files").upload(`campaigns/t/${uniq()}.png`, png, { contentType: "image/png" })).error).toBeNull();
    // Bucket MIME allowlist rejects SVG and HTML even for owners.
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
    expect((await owner.client.storage.from("public-media").upload(`creatives/t/${uniq()}.svg`, svg, { contentType: "image/svg+xml" })).error).not.toBeNull();
    expect((await owner.client.storage.from("private-files").upload(`campaigns/t/${uniq()}.html`, svg, { contentType: "text/html" })).error).not.toBeNull();
  });
});
