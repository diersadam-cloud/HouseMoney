import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice, type DB } from "./helpers";
import { handlers } from "@/lib/jobs/handlers";

const OFFER = "v=0\r\n[test-sdp-offer]";

describe("intercom", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let kitchen: Awaited<ReturnType<typeof pairDevice>>;
  let den: Awaited<ReturnType<typeof pairDevice>>;
  let other: Awaited<ReturnType<typeof newHousehold>>;

  beforeAll(async () => {
    h = await newHousehold("intercom");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    kitchen = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    den = await pairDevice(h.owner.client, h.householdId, "test-Den");
    other = await newHousehold("intercom-other");
  });

  const send = (c: DB, body: string, opts: { all?: boolean; devices?: string[]; members?: string[] } = {}) =>
    c.rpc("send_intercom_message", { p_household_id: h.householdId, p_body: body, p_target_all: opts.all ?? false, p_device_ids: opts.devices ?? [], p_member_ids: opts.members ?? [] });
  const visible = async (c: DB, id: string) => ((await c.from("intercom_messages").select("id").eq("id", id)).data ?? []).length === 1;

  it("lists rooms to any member with intercom access, without device settings", async () => {
    const { data, error } = await teen.client.rpc("intercom_rooms", { p_household_id: h.householdId });
    expect(error).toBeNull();
    expect(data!.map((r) => r.name).sort()).toEqual(["test-Den", "test-Kitchen"]);
    expect(Object.keys(data![0]!).sort()).toEqual(["allow_dropin", "id", "last_seen_at", "name", "online", "room"]);
    // Teens can't read the devices table itself.
    expect((await teen.client.from("devices").select("id").eq("household_id", h.householdId)).data).toEqual([]);
    // Other households can't list them.
    expect((await other.owner.client.rpc("intercom_rooms", { p_household_id: h.householdId })).error).not.toBeNull();
  });

  it("targeted announcements are visible only to the sender, the targets and managers", async () => {
    const { data: id, error } = await send(h.owner.client, "test-Dinner in the kitchen", { devices: [kitchen.deviceId] });
    expect(error).toBeNull();
    expect(await visible(h.owner.client, id!)).toBe(true);
    expect(await visible(kitchen.client, id!)).toBe(true);
    expect(await visible(den.client, id!)).toBe(false);
    expect(await visible(teen.client, id!)).toBe(false);
    expect(await visible(other.owner.client, id!)).toBe(false);
  });

  it("household-wide announcements reach everyone; addressed people also get a notification", async () => {
    const { data: all } = await send(h.owner.client, "test-Leaving in 10", { all: true });
    expect(await visible(teen.client, all!)).toBe(true);
    expect(await visible(guest.client, all!)).toBe(true);
    expect(await visible(den.client, all!)).toBe(true);

    const { data: toTeen } = await send(kitchen.client, "test-Come help please", { members: [teen.memberId] });
    expect(await visible(teen.client, toTeen!)).toBe(true);
    const { data: n } = await teen.client.from("notifications").select("title,category,link").eq("dedupe_key", `intercom:${toTeen}:${teen.memberId}`);
    expect(n).toEqual([{ title: "Message from test-Kitchen", category: "intercom", link: "/intercom" }]);
  });

  it("guests can listen but not send; targets must belong to the household", async () => {
    expect((await send(guest.client, "test-hi", { all: true })).error?.message).toMatch(/Not allowed/);
    expect((await send(h.owner.client, "test-x", { devices: [crypto.randomUUID()] })).error?.message).toMatch(/room/);
    expect((await send(h.owner.client, "test-x", { members: [other.ownerMemberId] })).error?.message).toMatch(/person/);
    expect((await send(h.owner.client, "  ", { all: true })).error).not.toBeNull();
  });

  it("quick replies are recorded and visible with the message; no direct writes", async () => {
    const { data: id } = await send(h.owner.client, "test-Who wants pizza?", { all: true });
    expect((await den.client.rpc("reply_intercom_message", { p_message_id: id!, p_reply: "On my way" })).error).toBeNull();
    const { data } = await h.owner.client.from("intercom_replies").select("reply,device_id").eq("message_id", id!);
    expect(data).toEqual([{ reply: "On my way", device_id: den.deviceId }]);
    expect((await guest.client.rpc("reply_intercom_message", { p_message_id: id!, p_reply: "OK" })).error).not.toBeNull();
    expect((await h.owner.client.from("intercom_messages").insert({ household_id: h.householdId, body: "x" } as never)).error).not.toBeNull();
    expect((await h.owner.client.from("intercom_replies").insert({ message_id: id!, household_id: h.householdId, reply: "x" } as never)).error).not.toBeNull();
  });

  it("calls: only participants see signalling; only the callee answers", async () => {
    const { data: callId, error } = await h.owner.client.rpc("start_intercom_call", { p_device_id: kitchen.deviceId, p_mode: "call", p_offer: OFFER });
    expect(error).toBeNull();
    expect((await kitchen.client.from("intercom_calls").select("offer").eq("id", callId!).single()).data?.offer).toBe(OFFER);
    expect((await den.client.from("intercom_calls").select("id").eq("id", callId!)).data).toEqual([]);
    expect((await teen.client.from("intercom_calls").select("id").eq("id", callId!)).data).toEqual([]);

    // Busy room
    expect((await teen.client.rpc("start_intercom_call", { p_device_id: kitchen.deviceId, p_mode: "call", p_offer: OFFER })).error?.message).toMatch(/already on a call/);
    // Wrong party can't answer
    expect((await den.client.rpc("answer_intercom_call", { p_call_id: callId!, p_answer: "x" })).error).not.toBeNull();
    expect((await teen.client.rpc("end_intercom_call", { p_call_id: callId!, p_status: "ended" })).error).not.toBeNull();

    expect((await kitchen.client.rpc("answer_intercom_call", { p_call_id: callId!, p_answer: "v=0 answer" })).error).toBeNull();
    const row = (await h.owner.client.from("intercom_calls").select("status,answer").eq("id", callId!).single()).data;
    expect(row).toEqual({ status: "active", answer: "v=0 answer" });
    expect((await h.owner.client.rpc("end_intercom_call", { p_call_id: callId!, p_status: "ended" })).error).toBeNull();
    expect((await kitchen.client.from("intercom_calls").select("status").eq("id", callId!).single()).data?.status).toBe("ended");
  });

  it("displays can call other rooms but not themselves; guests can't call", async () => {
    expect((await kitchen.client.rpc("start_intercom_call", { p_device_id: kitchen.deviceId, p_mode: "call", p_offer: OFFER })).error?.message).toMatch(/itself/);
    const { data: c, error } = await kitchen.client.rpc("start_intercom_call", { p_device_id: den.deviceId, p_mode: "call", p_offer: OFFER });
    expect(error).toBeNull();
    expect((await den.client.rpc("end_intercom_call", { p_call_id: c!, p_status: "declined" })).error).toBeNull();
    expect((await guest.client.rpc("start_intercom_call", { p_device_id: den.deviceId, p_mode: "call", p_offer: OFFER })).error?.message).toMatch(/Not allowed/);
    expect((await other.owner.client.rpc("start_intercom_call", { p_device_id: den.deviceId, p_mode: "call", p_offer: OFFER })).error?.message).toMatch(/Not allowed/);
  });

  it("drop in requires the room to allow it and an adult caller", async () => {
    const dropin = (c: DB) => c.rpc("start_intercom_call", { p_device_id: den.deviceId, p_mode: "dropin", p_offer: OFFER });
    expect((await dropin(h.owner.client)).error?.message).toMatch(/Drop-in is not allowed/);
    expect((await h.owner.client.from("devices").update({ allow_dropin: true }).eq("id", den.deviceId)).error).toBeNull();
    expect((await dropin(teen.client)).error?.message).toMatch(/Drop-in is not allowed/);
    expect((await dropin(kitchen.client)).error?.message).toMatch(/Drop-in is not allowed/); // display without an adult profile
    const { data: c, error } = await dropin(h.owner.client);
    expect(error).toBeNull();
    await h.owner.client.rpc("end_intercom_call", { p_call_id: c!, p_status: "ended" });
    const { data: audit } = await admin.from("audit_logs").select("action").eq("household_id", h.householdId).eq("action", "intercom.call_started");
    expect(audit!.length).toBeGreaterThanOrEqual(3);
  });

  it("rooms with the intercom turned off can't be called or targeted and drop out of the list", async () => {
    await h.owner.client.from("devices").update({ intercom_enabled: false }).eq("id", den.deviceId);
    expect((await h.owner.client.rpc("start_intercom_call", { p_device_id: den.deviceId, p_mode: "call", p_offer: OFFER })).error?.message).toMatch(/not available/);
    expect((await send(h.owner.client, "test-x", { devices: [den.deviceId] })).error?.message).toMatch(/room/);
    const { data } = await h.owner.client.rpc("intercom_rooms", { p_household_id: h.householdId });
    expect(data!.map((r) => r.name)).toEqual(["test-Kitchen"]);
    await h.owner.client.from("devices").update({ intercom_enabled: true }).eq("id", den.deviceId);
  });

  it("the worker marks unanswered calls missed and closes abandoned ones", async () => {
    const { data: ringing } = await h.owner.client.rpc("start_intercom_call", { p_device_id: kitchen.deviceId, p_mode: "call", p_offer: OFFER });
    const ctx = { admin, fetcher: fetch, now: () => new Date(Date.now() + 61_000) };
    await handlers["intercom.expire_calls"]!({}, ctx, { household_id: null, id: 0 });
    expect((await h.owner.client.from("intercom_calls").select("status,ended_at").eq("id", ringing!).single()).data?.status).toBe("missed");

    const { data: active } = await h.owner.client.rpc("start_intercom_call", { p_device_id: kitchen.deviceId, p_mode: "call", p_offer: OFFER });
    await kitchen.client.rpc("answer_intercom_call", { p_call_id: active!, p_answer: "a" });
    await handlers["intercom.expire_calls"]!({}, { ...ctx, now: () => new Date(Date.now() + 10 * 60_000) }, { household_id: null, id: 0 });
    expect((await h.owner.client.from("intercom_calls").select("status").eq("id", active!).single()).data?.status).toBe("active");
    await handlers["intercom.expire_calls"]!({}, { ...ctx, now: () => new Date(Date.now() + 2 * 3600_000 + 60_000) }, { household_id: null, id: 0 });
    expect((await h.owner.client.from("intercom_calls").select("status").eq("id", active!).single()).data?.status).toBe("ended");
  });
});
