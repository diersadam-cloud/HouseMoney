import { describe, it, expect, beforeAll } from "vitest";
import { admin, newHousehold, addLogin, pairDevice, signIn, newUser, type DB } from "./helpers";

const T0 = "2026-12-10T15:00:00Z";
const T1 = "2026-12-10T16:00:00Z";

function eventRow(householdId: string, calendarId: string, memberId: string | null, extra: Record<string, unknown> = {}) {
  return {
    household_id: householdId,
    calendar_id: calendarId,
    title: "Dentist",
    starts_at: T0,
    ends_at: T1,
    timezone: "America/New_York",
    created_by_member: memberId,
    ...extra,
  };
}

describe("household creation", () => {
  it("creates owner, default calendar and starter layout; no invented data", async () => {
    const { householdId, owner } = await newHousehold("create");
    const { data: members } = await owner.client.from("members").select("role,display_name").eq("household_id", householdId);
    expect(members).toEqual([{ role: "owner", display_name: "Owner" }]);
    const { data: cals } = await owner.client.from("calendars").select("name,visibility").eq("household_id", householdId);
    expect(cals).toEqual([{ name: "Family", visibility: "household" }]);
    const { count: events } = await owner.client.from("calendar_events").select("*", { count: "exact", head: true }).eq("household_id", householdId);
    expect(events).toBe(0);
    const { data: layouts } = await owner.client.from("dashboard_layouts").select("id,is_default").eq("household_id", householdId);
    expect(layouts).toHaveLength(1);
  });

  it("rejects an invalid time zone and a second owned household", async () => {
    const u = await newUser("tz");
    const bad = await u.client.rpc("create_household", { p_name: "X", p_timezone: "Mars/Olympus", p_owner_name: "A" });
    expect(bad.error?.message).toMatch(/time zone/i);
    const { owner } = await newHousehold("second");
    const again = await owner.client.rpc("create_household", { p_name: "Y", p_timezone: "UTC", p_owner_name: "A" });
    expect(again.error?.message).toMatch(/already own/i);
  });

  it("anonymous callers cannot read anything or create households", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const r = await anon.from("households").select("id");
    expect(r.data ?? []).toHaveLength(0);
    const rpc = await anon.rpc("create_household", { p_name: "x", p_timezone: "UTC", p_owner_name: "x" });
    expect(rpc.error).toBeTruthy();
  });
});

describe("cross-household isolation", () => {
  let a: Awaited<ReturnType<typeof newHousehold>>;
  let b: Awaited<ReturnType<typeof newHousehold>>;
  let aCal: string;
  beforeAll(async () => {
    a = await newHousehold("iso-a");
    b = await newHousehold("iso-b");
    aCal = (await a.owner.client.from("calendars").select("id").eq("household_id", a.householdId).single()).data!.id;
    const ins = await a.owner.client.from("calendar_events").insert(eventRow(a.householdId, aCal, a.ownerMemberId));
    expect(ins.error).toBeNull();
  });

  it("household B sees none of A's rows", async () => {
    for (const table of ["households", "members", "calendars", "calendar_events", "dashboard_layouts", "dashboard_widgets", "audit_logs"] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (b.owner.client.from(table).select("*") as any).eq(table === "households" ? "id" : "household_id", a.householdId);
      expect(data ?? [], table).toHaveLength(0);
    }
  });

  it("household B cannot write into A", async () => {
    const ins = await b.owner.client.from("calendar_events").insert(eventRow(a.householdId, aCal, b.ownerMemberId));
    expect(ins.error).toBeTruthy();
    const mem = await b.owner.client.from("members").insert({ household_id: a.householdId, role: "child", display_name: "Intruder" });
    expect(mem.error).toBeTruthy();
    const upd = await b.owner.client.from("households").update({ name: "pwned" }).eq("id", a.householdId).select();
    expect(upd.data ?? []).toHaveLength(0);
    const pair = await b.owner.client.rpc("create_device_pairing", { p_household_id: a.householdId, p_device_name: "x" });
    expect(pair.error).toBeTruthy();
  });

  it("an event cannot reference another household's calendar", async () => {
    const bCal = (await b.owner.client.from("calendars").select("id").eq("household_id", b.householdId).single()).data!.id;
    const ins = await b.owner.client.from("calendar_events").insert(eventRow(b.householdId, aCal, b.ownerMemberId));
    expect(ins.error).toBeTruthy();
    const ok = await b.owner.client.from("calendar_events").insert(eventRow(b.householdId, bCal, b.ownerMemberId));
    expect(ok.error).toBeNull();
  });
});

describe("roles, guards and secrets", () => {
  it("adults cannot escalate; admins cannot mint admins; owner cannot be removed", async () => {
    const h = await newHousehold("roles");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const selfPromote = await adult.client.from("members").update({ role: "admin" }).eq("id", adult.memberId);
    expect(selfPromote.error).toBeTruthy();
    // Adult can edit own display details
    const selfEdit = await adult.client.from("members").update({ color: "#336699" }).eq("id", adult.memberId).select();
    expect(selfEdit.error).toBeNull();
    expect(selfEdit.data).toHaveLength(1);

    const adm = await addLogin(h.owner.client, h.householdId, "admin");
    const promote = await adm.client.from("members").update({ role: "admin" }).eq("id", adult.memberId);
    expect(promote.error?.message).toMatch(/owner/i);
    const delOwner = await adm.client.from("members").delete().eq("id", h.ownerMemberId);
    expect(delOwner.error?.message).toMatch(/owner/i);
    const invAdmin = await adm.client.rpc("create_invitation", { p_household_id: h.householdId, p_role: "admin" });
    expect(invAdmin.error).toBeTruthy();
    // Admin can add a child profile
    const child = await adm.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "Kid" }).select().single();
    expect(child.error).toBeNull();
  });

  it("PIN hashes, integration secrets, OAuth states and profile sessions are not readable via the API", async () => {
    const h = await newHousehold("secrets");
    await h.owner.client.rpc("set_member_pin", { p_member_id: h.ownerMemberId, p_pin: "1234" });
    for (const t of ["member_pins", "integration_secrets", "oauth_states", "profile_sessions"]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r = await (h.owner.client as any).from(t).select("*");
      expect(r.data ?? [], t).toHaveLength(0);
    }
    const { data } = await h.owner.client.rpc("members_with_pin", { p_household_id: h.householdId });
    expect(data).toContain(h.ownerMemberId);
  });

  it("invitations are single use", async () => {
    const h = await newHousehold("inv");
    const { data: inv } = await h.owner.client.rpc("create_invitation", { p_household_id: h.householdId, p_role: "adult" });
    const u1 = await newUser("inv1");
    const u2 = await newUser("inv2");
    expect((await u1.client.rpc("accept_invitation", { p_token: inv![0]!.token })).error).toBeNull();
    expect((await u2.client.rpc("accept_invitation", { p_token: inv![0]!.token })).error).toBeTruthy();
  });

  it("audit log records security-relevant changes", async () => {
    const h = await newHousehold("audit");
    await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "Kid" });
    const { data } = await h.owner.client.from("audit_logs").select("action,entity_type").eq("household_id", h.householdId);
    expect(data).toEqual(expect.arrayContaining([
      { action: "create", entity_type: "households" },
      { action: "insert", entity_type: "members" },
    ]));
  });
});

describe("calendar visibility", () => {
  it("private calendars and private events stay private; busy blocks reveal only times", async () => {
    const h = await newHousehold("cal");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const shared = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;

    const priv = await h.owner.client.from("calendars")
      .insert({ household_id: h.householdId, name: "Owner private", visibility: "private", owner_member_id: h.ownerMemberId, kind: "personal" })
      .select().single();
    expect(priv.error).toBeNull();
    const adultsOnly = await h.owner.client.from("calendars")
      .insert({ household_id: h.householdId, name: "Adults", visibility: "adults" }).select().single();

    await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, priv.data!.id, h.ownerMemberId, { title: "Secret surgery" }));
    await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, adultsOnly.data!.id, h.ownerMemberId, { title: "Gift shopping" }));
    await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, shared, h.ownerMemberId, { title: "Private note", visibility: "private" }));
    await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, shared, h.ownerMemberId, { title: "Soccer" }));

    const adultTitles = (await adult.client.from("calendar_events").select("title").eq("household_id", h.householdId)).data!.map((e) => e.title).sort();
    expect(adultTitles).toEqual(["Gift shopping", "Soccer"]);
    const teenTitles = (await teen.client.from("calendar_events").select("title").eq("household_id", h.householdId)).data!.map((e) => e.title);
    expect(teenTitles).toEqual(["Soccer"]);

    const busy = await teen.client.rpc("busy_blocks", { p_household_id: h.householdId, p_from: "2026-12-01T00:00:00Z", p_to: "2027-01-01T00:00:00Z" });
    expect(busy.error).toBeNull();
    expect(busy.data).toHaveLength(3);
    expect(JSON.stringify(busy.data)).not.toMatch(/Secret|Gift|Private note/);

    // Adult cannot write to the owner's private calendar
    const w = await adult.client.from("calendar_events").insert(eventRow(h.householdId, priv.data!.id, adult.memberId));
    expect(w.error).toBeTruthy();
  });

  it("created_by_member must be the caller; teens cannot delete; read-only calendars reject writes", async () => {
    const h = await newHousehold("cal2");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const shared = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;
    const spoof = await teen.client.from("calendar_events").insert(eventRow(h.householdId, shared, h.ownerMemberId));
    expect(spoof.error).toBeTruthy();
    const own = await teen.client.from("calendar_events").insert(eventRow(h.householdId, shared, teen.memberId)).select().single();
    expect(own.error).toBeNull();
    const del = await teen.client.from("calendar_events").delete().eq("id", own.data!.id).select();
    expect(del.data ?? []).toHaveLength(0);

    // Read-only external calendar (created by the server/sync engine)
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "ics", display_name: "School" }).select().single();
    const { data: ro } = await admin.from("calendars").insert({ household_id: h.householdId, name: "School", source: "ics", integration_id: integ!.id, read_only: true }).select().single();
    const w = await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, ro!.id, h.ownerMemberId));
    expect(w.error).toBeTruthy();
  });

  it("version increments on edit (optimistic concurrency)", async () => {
    const h = await newHousehold("ver");
    const cal = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;
    const { data: ev } = await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, cal, h.ownerMemberId)).select().single();
    const u1 = await h.owner.client.from("calendar_events").update({ title: "A" }).eq("id", ev!.id).eq("version", 1).select().single();
    expect(u1.data!.version).toBe(2);
    const stale = await h.owner.client.from("calendar_events").update({ title: "B" }).eq("id", ev!.id).eq("version", 1).select();
    expect(stale.data).toHaveLength(0);
  });

  it("user edits on a writable Google calendar enqueue exactly one push job; sync-engine writes do not", async () => {
    const h = await newHousehold("push");
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "google_calendar", display_name: "G", member_id: h.ownerMemberId, status: "connected" }).select().single();
    const { data: cal } = await admin.from("calendars").insert({ household_id: h.householdId, name: "G", source: "google", integration_id: integ!.id, external_id: "primary" }).select().single();
    const { data: ev } = await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, cal!.id, h.ownerMemberId)).select().single();
    expect(ev!.sync_state).toBe("pending_push");
    await admin.from("calendar_events").update({ title: "From Google", sync_state: "synced" }).eq("id", ev!.id);
    const { data: jobs } = await admin.from("jobs").select("kind,payload").eq("household_id", h.householdId).eq("kind", "calendar.push_event");
    expect(jobs).toHaveLength(1);
  });
});

describe("display devices and profile switching", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let device: Awaited<ReturnType<typeof pairDevice>>;
  let childId: string;
  let adult: Awaited<ReturnType<typeof addLogin>>;
  let sharedCal: string;

  beforeAll(async () => {
    h = await newHousehold("dev");
    adult = await addLogin(h.owner.client, h.householdId, "adult");
    childId = (await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "Kid" }).select().single()).data!.id;
    sharedCal = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;
    await h.owner.client.from("calendars").insert({ household_id: h.householdId, name: "Adults", visibility: "adults" });
    await h.owner.client.from("calendar_events").insert(eventRow(h.householdId, sharedCal, h.ownerMemberId, { title: "Soccer" }));
    device = await pairDevice(h.owner.client, h.householdId);
  });

  it("pairing codes are single use", async () => {
    const r = await admin.rpc("claim_device_pairing", { p_code: device.code, p_auth_user_id: device.authUserId });
    expect(r.error?.message).toMatch(/invalid or expired/);
  });

  it("an unauthenticated-profile display is read-only on shared data", async () => {
    const cals = (await device.client.from("calendars").select("name").eq("household_id", h.householdId)).data!.map((c) => c.name);
    expect(cals).toEqual(["Family"]);
    const ins = await device.client.from("calendar_events").insert(eventRow(h.householdId, sharedCal, null));
    expect(ins.error).toBeTruthy();
    const upd = await device.client.from("households").update({ name: "x" }).eq("id", h.householdId).select();
    expect(upd.data ?? []).toHaveLength(0);
    const ctx = await device.client.rpc("my_context");
    expect(ctx.data![0]!.role).toBe("display");
  });

  it("child profile session: child role, no adult calendars, no event creation", async () => {
    const s = await device.client.rpc("start_profile_session", { p_member_id: childId });
    expect(s.error).toBeNull();
    const kid = await signIn(device.email, device.password, { "x-fh-profile": s.data![0]!.token });
    const ctx = await kid.rpc("my_context");
    expect(ctx.data![0]!.role).toBe("child");
    expect(ctx.data![0]!.member_id).toBe(childId);
    const cals = (await kid.from("calendars").select("name").eq("household_id", h.householdId)).data!.map((c) => c.name);
    expect(cals).toEqual(["Family"]);
    const ins = await kid.from("calendar_events").insert(eventRow(h.householdId, sharedCal, childId));
    expect(ins.error).toBeTruthy();
    // A forged token gives display role, never child/adult
    const forged = await signIn(device.email, device.password, { "x-fh-profile": "00".repeat(32) });
    expect((await forged.rpc("my_context")).data![0]!.role).toBe("display");
  });

  it("adult profiles require a PIN; wrong PINs lock out after five attempts", async () => {
    const noPin = await device.client.rpc("start_profile_session", { p_member_id: adult.memberId });
    expect(noPin.error?.message).toMatch(/Set a PIN/);
    await adult.client.rpc("set_member_pin", { p_member_id: adult.memberId, p_pin: "4821" });
    const wrong = await device.client.rpc("start_profile_session", { p_member_id: adult.memberId, p_pin: "0000" });
    expect(wrong.data).toEqual([]);
    const right = await device.client.rpc("start_profile_session", { p_member_id: adult.memberId, p_pin: "4821" });
    expect(right.data![0]!.member_role).toBe("adult");
    const asAdult = await signIn(device.email, device.password, { "x-fh-profile": right.data![0]!.token });
    const ins = await asAdult.from("calendar_events").insert(eventRow(h.householdId, sharedCal, adult.memberId, { title: "Via display" }));
    expect(ins.error).toBeNull();
    for (let i = 0; i < 5; i++) await device.client.rpc("start_profile_session", { p_member_id: adult.memberId, p_pin: "1111" });
    const locked = await device.client.rpc("start_profile_session", { p_member_id: adult.memberId, p_pin: "4821" });
    expect(locked.error?.message).toMatch(/Too many attempts/);
  });

  it("devices cannot set PINs, create pairings or accept invitations", async () => {
    expect((await device.client.rpc("set_member_pin", { p_member_id: childId, p_pin: "1234" })).error).toBeTruthy();
    expect((await device.client.rpc("create_device_pairing", { p_household_id: h.householdId, p_device_name: "x" })).error).toBeTruthy();
    expect((await device.client.rpc("create_household", { p_name: "x", p_timezone: "UTC", p_owner_name: "x" })).error).toBeTruthy();
  });

  it("device role cap limits elevated profiles", async () => {
    await h.owner.client.rpc("set_member_pin", { p_member_id: h.ownerMemberId, p_pin: "2468" });
    await h.owner.client.from("devices").update({ max_profile_role: "adult" }).eq("id", device.deviceId);
    const s = await device.client.rpc("start_profile_session", { p_member_id: h.ownerMemberId, p_pin: "2468" });
    const asOwner = await signIn(device.email, device.password, { "x-fh-profile": s.data![0]!.token });
    expect((await asOwner.rpc("my_context")).data![0]!.role).toBe("adult");
    const upd = await asOwner.from("households").update({ name: "x" }).eq("id", h.householdId).select();
    expect(upd.data ?? []).toHaveLength(0);
  });

  it("revoked devices lose all access", async () => {
    const d2 = await pairDevice(h.owner.client, h.householdId, "Hall");
    expect((await h.owner.client.rpc("revoke_device", { p_device_id: d2.deviceId })).error).toBeNull();
    const { data } = await d2.client.from("calendar_events").select("id").eq("household_id", h.householdId);
    expect(data ?? []).toHaveLength(0);
    const ctx = await d2.client.rpc("my_context");
    expect(ctx.data ?? []).toHaveLength(0);
  });
});

describe("permission overrides", () => {
  it("member override beats role default; role override beats built-in default", async () => {
    const h = await newHousehold("perm");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const cal = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;
    await h.owner.client.from("role_permissions").insert({ household_id: h.householdId, role: "teen", module: "calendar", action: "create", allowed: false });
    expect((await teen.client.from("calendar_events").insert(eventRow(h.householdId, cal, teen.memberId))).error).toBeTruthy();
    await h.owner.client.from("member_permissions").insert({ household_id: h.householdId, member_id: teen.memberId, module: "calendar", action: "create", allowed: true });
    expect((await teen.client.from("calendar_events").insert(eventRow(h.householdId, cal, teen.memberId))).error).toBeNull();
    // Teen cannot grant themselves permissions
    const self = await teen.client.from("member_permissions").insert({ household_id: h.householdId, member_id: teen.memberId, module: "settings", action: "manage", allowed: true });
    expect(self.error).toBeTruthy();
  });
});

describe("job queue", () => {
  async function enqueue(key: string, maxAttempts = 2) {
    const { data, error } = await admin.from("jobs").insert({ kind: "test.noop", idempotency_key: key, max_attempts: maxAttempts }).select().single();
    if (error) throw error;
    return data!;
  }

  it("only the service role can claim jobs", async () => {
    const u = await newUser("jobs");
    const r = await (u.client as DB).rpc("claim_jobs", { p_worker: "x" });
    expect(r.error).toBeTruthy();
  });

  it("idempotency keys prevent duplicates", async () => {
    const key = `dup-${Math.random()}`;
    await enqueue(key);
    const again = await admin.from("jobs").insert({ kind: "test.noop", idempotency_key: key });
    expect(again.error?.code).toBe("23505");
  });

  it("claim → fail with backoff → dead-letter after max attempts; expired leases are reclaimed", async () => {
    const job = await enqueue(`retry-${Math.random()}`, 2);
    const c1 = await admin.rpc("claim_jobs", { p_worker: "w1", p_kinds: ["test.noop"], p_limit: 100 });
    expect(c1.data!.some((j) => j.id === job.id)).toBe(true);
    // A second worker cannot claim a leased job
    const c2 = await admin.rpc("claim_jobs", { p_worker: "w2", p_kinds: ["test.noop"], p_limit: 100 });
    expect(c2.data!.some((j) => j.id === job.id)).toBe(false);
    expect((await admin.rpc("fail_job", { p_job_id: job.id, p_worker: "w1", p_error: "boom" })).data).toBe("failed");
    const after = (await admin.from("jobs").select("run_at,status").eq("id", job.id).single()).data!;
    expect(new Date(after.run_at).getTime()).toBeGreaterThan(Date.now() + 15_000);
    // Make it due and simulate a crashed worker (lease expired)
    await admin.from("jobs").update({ run_at: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);
    await admin.rpc("claim_jobs", { p_worker: "w3", p_kinds: ["test.noop"], p_limit: 100, p_lease_seconds: 1 });
    await admin.from("jobs").update({ locked_until: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);
    const c4 = await admin.rpc("claim_jobs", { p_worker: "w4", p_kinds: ["test.noop"], p_limit: 100 });
    expect(c4.data!.some((j) => j.id === job.id)).toBe(true);
    // Stale worker can't complete a job it lost
    expect((await admin.rpc("complete_job", { p_job_id: job.id, p_worker: "w3" })).data).toBe(false);
    expect((await admin.rpc("fail_job", { p_job_id: job.id, p_worker: "w4", p_error: "boom" })).data).toBe("dead");
  });

  it("due schedules enqueue once per slot", async () => {
    const { data: s } = await admin.from("job_schedules").insert({ kind: "test.sched", interval_seconds: 3600, next_run_at: new Date(Date.now() - 1000).toISOString(), payload: { n: Math.random() } }).select().single();
    await admin.rpc("enqueue_due_schedules");
    await admin.rpc("enqueue_due_schedules");
    const { data: jobs } = await admin.from("jobs").select("id").like("idempotency_key", `sched:${s!.id}:%`);
    expect(jobs).toHaveLength(1);
    await admin.from("job_schedules").delete().eq("id", s!.id);
    await admin.from("jobs").delete().like("kind", "test.%"); // leave no fixture jobs for a dev worker
  });
});
