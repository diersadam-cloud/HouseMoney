import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";
import { deliverPush, type PushSender } from "@/lib/push/deliver";

const endpoint = (s: string) => `https://push.example.test/${s}-${Math.random().toString(36).slice(2)}`;
const keys = { p: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", a: "tBHItJI5svbpez7KI4CCXg" };

describe("push notifications", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let adult: Awaited<ReturnType<typeof addLogin>>;
  let ownerSub: string, teenSub: string, ownerEndpoint: string;

  beforeAll(async () => {
    h = await newHousehold("push");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    adult = await addLogin(h.owner.client, h.householdId, "adult");
    ownerEndpoint = endpoint("owner");
    ownerSub = (await h.owner.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: ownerEndpoint, p_p256dh: keys.p, p_auth: keys.a, p_user_agent: "test" })).data!;
    teenSub = (await teen.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: endpoint("teen"), p_p256dh: keys.p, p_auth: keys.a, p_user_agent: "test" })).data!;
  });

  it("subscriptions are private to their owner and never expose keys", async () => {
    expect((await teen.client.from("push_subscriptions").select("id").eq("id", ownerSub)).data).toEqual([]);
    expect((await h.owner.client.from("push_subscriptions").select("endpoint").eq("id", ownerSub)).error).not.toBeNull(); // column not granted
    expect((await h.owner.client.from("push_subscriptions").select("id,categories").eq("id", ownerSub)).data).toHaveLength(1);
    // Displays can't subscribe.
    const d = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    expect((await d.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: endpoint("d"), p_p256dh: keys.p, p_auth: keys.a, p_user_agent: "" })).error).not.toBeNull();
  });

  it("a browser endpoint moves to whoever signs in on it", async () => {
    const shared = endpoint("shared");
    await adult.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: shared, p_p256dh: keys.p, p_auth: keys.a, p_user_agent: "" });
    await teen.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: shared, p_p256dh: keys.p, p_auth: keys.a, p_user_agent: "" });
    const { data } = await admin.from("push_subscriptions").select("member_id").eq("endpoint", shared);
    expect(data).toEqual([{ member_id: teen.memberId }]);
    await admin.from("push_subscriptions").delete().eq("endpoint", shared);
  });

  it("every notification queues a push job; pending chores notify approvers", async () => {
    const { data: n } = await teen.client.rpc("send_test_notification", { p_household_id: h.householdId });
    expect((await admin.from("jobs").select("kind,payload").eq("idempotency_key", `push:${n}`)).data).toEqual([{ kind: "push.deliver", payload: { notification_id: n } }]);
    expect((await teen.client.rpc("send_test_notification", { p_household_id: h.householdId })).error?.message).toMatch(/Wait a moment/);
    const { data: chore } = await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "test-Dishes", assignee_member_id: teen.memberId, start_date: "2026-01-01" }).select("id").single();
    await teen.client.rpc("complete_chore", { p_chore_id: chore!.id });
    const { data: notes } = await admin.from("notifications").select("member_id,title").eq("household_id", h.householdId).eq("category", "chores");
    expect(notes!.map((x) => x.member_id).sort()).toEqual([adult.memberId, h.ownerMemberId].sort()); // adults with chores:manage, not the teen
    expect(notes![0]!.title).toBe("teen finished a chore");
  });

  it("delivers to the right devices, respects categories and sensitivity, and disables gone endpoints", async () => {
    const sent: string[] = [];
    const ok: PushSender = async (t) => { sent.push(t.endpoint); return { statusCode: 201 }; };
    const mk = async (fields: Record<string, unknown>) => (await admin.from("notifications").insert({ household_id: h.householdId, category: "reminder", title: "test-Note", ...fields } as never).select("id").single()).data!.id as string;

    expect(await deliverPush(admin, await mk({ member_id: teen.memberId }), ok)).toBe("1 sent, 0 failed");
    expect(sent).toHaveLength(1);
    // Household-wide sensitive: adults only (the owner), not the teen.
    sent.length = 0;
    await deliverPush(admin, await mk({ sensitive: true }), ok);
    expect(sent).toEqual([ownerEndpoint]);
    // Category switched off on the owner's device.
    await h.owner.client.from("push_subscriptions").update({ categories: ["intercom"] }).eq("id", ownerSub);
    sent.length = 0;
    expect(await deliverPush(admin, await mk({ member_id: h.ownerMemberId }), ok)).toBe("no devices");
    // Not configured -> skipped with an honest reason.
    const id = await mk({ member_id: teen.memberId });
    expect(await deliverPush(admin, id, null)).toBe("not configured");
    expect((await admin.from("notification_deliveries").select("status,last_error").eq("notification_id", id).single()).data).toEqual({ status: "skipped", last_error: "push not configured (VAPID keys missing)" });
    // 410 Gone disables the device.
    const gone: PushSender = async () => { throw Object.assign(new Error("Gone"), { statusCode: 410 }); };
    const id2 = await mk({ member_id: teen.memberId });
    expect(await deliverPush(admin, id2, gone)).toBe("0 sent, 1 failed");
    expect((await admin.from("push_subscriptions").select("disabled_at").eq("id", teenSub).single()).data!.disabled_at).not.toBeNull();
    expect((await admin.from("notification_deliveries").select("status").eq("notification_id", id2).single()).data!.status).toBe("failed");
  });
});
