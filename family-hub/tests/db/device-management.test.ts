import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";

describe("device management", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let adult: Awaited<ReturnType<typeof addLogin>>;
  let kitchen: Awaited<ReturnType<typeof pairDevice>>;
  let den: Awaited<ReturnType<typeof pairDevice>>;

  beforeAll(async () => {
    h = await newHousehold("devmgmt");
    adult = await addLogin(h.owner.client, h.householdId, "adult");
    kitchen = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    den = await pairDevice(h.owner.client, h.householdId, "test-Den");
  });

  it("stores reported telemetry within range; only the device itself can report", async () => {
    const { data, error } = await kitchen.client.rpc("device_report", { p_state: {
      platform: "android", osName: "Android", osVersion: "14", model: "onn. 11 Tablet Pro", appVersion: "1.0.0",
      battery: 87.6, charging: true, volume: 140, muted: false, brightness: -5, audioOutput: "JBL Go 3 (Bluetooth)",
      audioDevices: [{ name: "JBL Go 3", type: "bluetooth_a2dp", connected: true }], capabilities: { volume: true, brightness: true, deviceOwner: false },
    } as never });
    expect(error).toBeNull();
    expect(data![0]!.revoked).toBe(false);
    const { data: d } = await h.owner.client.from("devices").select("platform,model,battery_level,charging,volume_level,brightness,audio_output,capabilities").eq("id", kitchen.deviceId).single();
    expect(d).toEqual({ platform: "android", model: "onn. 11 Tablet Pro", battery_level: 88, charging: true, volume_level: 100, brightness: 0, audio_output: "JBL Go 3 (Bluetooth)", capabilities: { volume: true, brightness: true, deviceOwner: false } });
    expect((await h.owner.client.rpc("device_report", { p_state: {} as never })).error).not.toBeNull();
  });

  it("only administrators send commands; each device sees only its own; acks are idempotent", async () => {
    expect((await adult.client.rpc("send_device_command", { p_device_ids: [kitchen.deviceId], p_kind: "mute" })).error).not.toBeNull();
    const { data: n, error } = await h.owner.client.rpc("send_device_command", { p_device_ids: [kitchen.deviceId, den.deviceId], p_kind: "set_volume", p_payload: { level: 40 } as never });
    expect(error).toBeNull();
    expect(n).toBe(2);
    const mine = (await kitchen.client.from("device_commands").select("id,device_id,kind,payload")).data!;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ device_id: kitchen.deviceId, kind: "set_volume", payload: { level: 40 } });
    expect((await den.client.rpc("ack_device_command", { p_command_id: mine[0]!.id, p_status: "done" })).error).not.toBeNull(); // not den's
    await kitchen.client.rpc("ack_device_command", { p_command_id: mine[0]!.id, p_status: "delivered" });
    await kitchen.client.rpc("ack_device_command", { p_command_id: mine[0]!.id, p_status: "done", p_result: { volume: 40, muted: false } as never });
    await kitchen.client.rpc("ack_device_command", { p_command_id: mine[0]!.id, p_status: "failed" }); // late replay ignored
    const { data: row } = await h.owner.client.from("device_commands").select("status,result,delivered_at,completed_at").eq("id", mine[0]!.id).single();
    expect(row).toMatchObject({ status: "done", result: { volume: 40, muted: false } });
    expect(row!.completed_at).not.toBeNull();
    // Cross-household devices are rejected.
    const other = await newHousehold("devmgmt-other");
    expect((await other.owner.client.rpc("send_device_command", { p_device_ids: [kitchen.deviceId], p_kind: "reload" })).error).not.toBeNull();
    const audit = (await admin.from("audit_logs").select("action").eq("household_id", h.householdId).eq("action", "device.command")).data!;
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("policies: administrators write household defaults and device overrides; devices read their own", async () => {
    expect((await h.owner.client.from("device_policies").upsert({ household_id: h.householdId, policy: { volume: { level: 30 } } as never })).error).toBeNull();
    expect((await adult.client.from("device_policies").update({ policy: {} as never }).eq("household_id", h.householdId).select("household_id")).data).toEqual([]);
    expect((await adult.client.from("devices").update({ policy: { volume: { level: 100 } } as never }).eq("id", kitchen.deviceId).select("id")).data).toEqual([]);
    expect((await h.owner.client.from("devices").update({ policy: { volume: { level: 55 } } as never, room: "Kitchen" }).eq("id", kitchen.deviceId).select("id")).data).toHaveLength(1);
    const { data } = await kitchen.client.rpc("device_report", { p_state: {} as never });
    expect(data![0]!.policy).toEqual({ household: { volume: { level: 30 } }, device: { volume: { level: 55 } } });
    expect((await kitchen.client.from("device_policies").select("policy").eq("household_id", h.householdId).single()).data).toEqual({ policy: { volume: { level: 30 } } });
  });
});

describe("speaker watch", () => {
  it("alerts device managers once a day when a tablet plays through the wrong output for 15 minutes", async () => {
    const h = await newHousehold("audiowatch");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const d = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    await d.client.rpc("device_report", { p_state: { audioOutput: "Built-in speaker" } as never });
    await d.client.rpc("device_report_audio", { p_mismatch: true });
    const since = (await admin.from("devices").select("audio_mismatch_since").eq("id", d.deviceId).single()).data!.audio_mismatch_since;
    expect(since).not.toBeNull();
    await d.client.rpc("device_report_audio", { p_mismatch: true }); // still mismatched: the start time stays
    expect((await admin.from("devices").select("audio_mismatch_since").eq("id", d.deviceId).single()).data!.audio_mismatch_since).toBe(since);
    expect((await admin.rpc("run_audio_watch")).data).toBe(0); // not yet 15 minutes
    await admin.from("devices").update({ audio_mismatch_since: new Date(Date.now() - 20 * 60_000).toISOString() }).eq("id", d.deviceId);
    expect((await admin.rpc("run_audio_watch")).data).toBe(1); // the owner only (adults don't manage devices)
    expect((await admin.rpc("run_audio_watch")).data).toBe(0); // deduped
    const { data: n } = await admin.from("notifications").select("member_id,title").eq("household_id", h.householdId).eq("category", "devices");
    expect(n).toEqual([{ member_id: h.ownerMemberId, title: "test-Kitchen: speaker not connected" }]);
    expect(adult.memberId).not.toBe(h.ownerMemberId);
    await d.client.rpc("device_report_audio", { p_mismatch: false });
    expect((await admin.from("devices").select("audio_mismatch_since").eq("id", d.deviceId).single()).data!.audio_mismatch_since).toBeNull();
  });
});

describe("offline sync de-duplication", () => {
  it("claims each offline action id once per device", async () => {
    const h = await newHousehold("offsync");
    const d = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    const other = await pairDevice(h.owner.client, h.householdId, "test-Den");
    expect((await d.client.rpc("claim_sync_action", { p_client_action_id: "action-0001", p_kind: "chore_done" })).data).toBe(true);
    expect((await d.client.rpc("claim_sync_action", { p_client_action_id: "action-0001", p_kind: "chore_done" })).data).toBe(false);
    expect((await other.client.rpc("claim_sync_action", { p_client_action_id: "action-0001", p_kind: "chore_done" })).data).toBe(true); // per device
    expect((await h.owner.client.rpc("claim_sync_action", { p_client_action_id: "action-0002", p_kind: "x" })).error).not.toBeNull(); // people can't
  });
});

describe("Fully Kiosk Remote Admin poll", () => {
  it("records each tablet's real reachability; credentials are never readable through the API", async () => {
    const { handlers } = await import("@/lib/jobs/handlers");
    const { storeFullyRemote } = await import("@/lib/devices/fully-connection");
    const { startFakeFullyRemote } = await import("../fixtures/fake-fully");
    const remote = await startFakeFullyRemote();
    const h = await newHousehold("fully");
    const up = await pairDevice(h.owner.client, h.householdId, "Up");
    const down = await pairDevice(h.owner.client, h.householdId, "Down");
    await storeFullyRemote(admin, h.householdId, up.deviceId, remote.url, { kind: "token", secret: remote.token });
    await storeFullyRemote(admin, h.householdId, down.deviceId, "http://127.0.0.1:9", { kind: "token", secret: "x" });
    try {
      await handlers["devices.fully_poll"]!({}, { admin, fetcher: fetch, now: () => new Date() }, { household_id: null, id: 0 });
      const rows = (await h.owner.client.from("device_remote_admin").select("device_id,last_status,last_info").eq("household_id", h.householdId)).data!;
      expect(rows.find((r) => r.device_id === up.deviceId)).toMatchObject({ last_status: "ok", last_info: { batteryLevel: 64, deviceModel: "[TEST] onn. tablet" } });
      expect(rows.find((r) => r.device_id === down.deviceId)?.last_status).toBe("unreachable");
      expect((await h.owner.client.from("device_remote_admin").select("ciphertext")).error).not.toBeNull();
      expect((await up.client.from("device_remote_admin").select("device_id").eq("household_id", h.householdId)).data).toEqual([]);
      expect((await h.owner.client.from("device_remote_admin").insert({ device_id: up.deviceId, household_id: h.householdId, base_url: "http://x:1", auth_kind: "token", ciphertext: "x" } as never)).error).not.toBeNull();
    } finally {
      await remote.close();
    }
  });
});
