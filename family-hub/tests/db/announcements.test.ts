import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";
import { handlers } from "@/lib/jobs/handlers";

const nyNow = (offsetMin = 0) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(Date.now() + offsetMin * 60_000));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
};
const run = () => handlers["announcements.rules"]!({}, { admin, fetcher: fetch, now: () => new Date() }, { household_id: null, id: 0 });

describe("spoken announcements", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let kitchen: Awaited<ReturnType<typeof pairDevice>>;
  let den: Awaited<ReturnType<typeof pairDevice>>;
  let hall: Awaited<ReturnType<typeof pairDevice>>;

  beforeAll(async () => {
    h = await newHousehold("announce");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    kitchen = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    den = await pairDevice(h.owner.client, h.householdId, "test-Den");
    hall = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    await h.owner.client.from("devices").update({ room: "Kitchen" }).eq("id", kitchen.deviceId);
    await h.owner.client.from("devices").update({ room: "Upstairs" }).in("id", [den.deviceId]);
    await h.owner.client.from("devices").update({ intercom_enabled: false }).eq("id", hall.deviceId);
  });

  const deliveries = async (aid: string) => ((await admin.from("announcement_deliveries").select("device_id,status").eq("announcement_id", aid)).data ?? []).map((d) => d.device_id).sort();

  it("resolves targets: everyone (intercom-enabled tablets), rooms, and single devices", async () => {
    const all = (await teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Dinner!" })).data!;
    expect(await deliveries(all)).toEqual([kitchen.deviceId, den.deviceId].sort()); // hall has the intercom off
    const room = (await teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Kitchen only", p_target_all: false, p_rooms: ["kitchen"] })).data!;
    expect(await deliveries(room)).toEqual([kitchen.deviceId]);
    const one = (await teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Den only", p_target_all: false, p_device_ids: [den.deviceId] })).data!;
    expect(await deliveries(one)).toEqual([den.deviceId]);
    expect((await guest.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-x" })).error).not.toBeNull();
  });

  it("blocks duplicates and schedules future announcements through the job queue", async () => {
    const send = () => teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Once", p_dedupe_key: "tap-123" });
    expect((await send()).error).toBeNull();
    expect((await send()).error?.message).toMatch(/already sent/);
    const later = new Date(Date.now() + 3600_000).toISOString();
    const { data: aid } = await teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Later", p_scheduled_for: later });
    expect(await deliveries(aid!)).toEqual([]);
    expect((await admin.from("jobs").select("kind,run_at").eq("idempotency_key", `announce:${aid}`).single()).data!.kind).toBe("announcement.dispatch");
    expect((await guest.client.rpc("cancel_announcement", { p_id: aid! })).error).not.toBeNull();
    expect((await teen.client.rpc("cancel_announcement", { p_id: aid! })).error).toBeNull(); // the sender may cancel
    await handlers["announcement.dispatch"]!({ announcement_id: aid }, { admin, fetcher: fetch, now: () => new Date() }, { household_id: null, id: 0 });
    expect(await deliveries(aid!)).toEqual([]); // cancelled: nothing is delivered
  });

  it("playback status only moves forward and only the target device can report it", async () => {
    const { data: aid } = await teen.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "test-Status", p_target_all: false, p_device_ids: [kitchen.deviceId] });
    const { data: d } = await kitchen.client.from("announcement_deliveries").select("id,status").eq("announcement_id", aid!).single();
    expect(d!.status).toBe("queued");
    expect((await den.client.rpc("ack_announcement", { p_delivery_id: d!.id, p_status: "played" })).error).not.toBeNull();
    for (const s of ["delivered", "playing", "played", "playing", "failed"]) await kitchen.client.rpc("ack_announcement", { p_delivery_id: d!.id, p_status: s });
    expect((await h.owner.client.from("announcement_deliveries").select("status").eq("id", d!.id).single()).data!.status).toBe("played");
    // The target reads the text; the household's announcement history is visible to anyone with intercom access,
    // but other households see nothing.
    expect((await kitchen.client.from("announcements").select("text").eq("id", aid!).single()).data!.text).toBe("test-Status");
    const other = await newHousehold("announce-other");
    expect((await other.owner.client.from("announcements").select("id").eq("id", aid!)).data).toEqual([]);
    expect((await other.owner.client.from("announcement_deliveries").select("id").eq("announcement_id", aid!)).data).toEqual([]);
  });

  it("automatic rules speak once per day, from real data, and never read private events aloud", async () => {
    const now = nyNow(-1);
    const add = (o: Record<string, unknown>) => h.owner.client.from("announcement_rules").insert({ household_id: h.householdId, ...o } as never).select("id").single();
    expect((await teen.client.from("announcement_rules").insert({ household_id: h.householdId, kind: "custom", label: "x", time: now.time, text: "x" })).error).not.toBeNull(); // needs intercom:manage
    await add({ kind: "bedtime", label: "Bedtime", time: now.time, text: "test-Time for bed!" });
    const kid = (await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "test-Kid" }).select("id").single()).data!.id;
    await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "test-Feed fish", assignee_member_id: kid, frequency: "daily", start_date: now.date });
    await add({ kind: "chore", label: "Chores", time: now.time });
    await add({ kind: "meal", label: "Dinner", time: now.time }); // nothing planned -> silent
    const { data: cal } = await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).limit(1).single();
    const start = new Date(Date.now() + 15 * 60_000 + 20_000);
    for (const [title, visibility] of [["test-Soccer", "default"], ["test-Therapy", "private"]] as const) {
      const r = await h.owner.client.from("calendar_events").insert({ household_id: h.householdId, calendar_id: cal!.id, title, visibility, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600_000).toISOString(), timezone: "America/New_York", created_by_member: h.ownerMemberId });
      expect(r.error).toBeNull();
    }
    await add({ kind: "event", label: "Event reminders", minutes_before: 15 });

    await run();
    await run(); // second tick: nothing new
    const { data: spoken } = await admin.from("announcements").select("text,source").eq("household_id", h.householdId).neq("source", "manual").neq("source", "schedule").order("text");
    expect(spoken!.map((a) => a.text)).toEqual(["Chore reminder. test-Kid, you still have test-Feed fish.", "Reminder: test-Soccer starts in 15 minutes.", "test-Time for bed!"]);
  });
});
