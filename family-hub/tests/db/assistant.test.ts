import { describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold } from "./helpers";

describe("assistant data", () => {
  it("chats are private to their person; only the server writes; the daily cap is atomic", async () => {
    const h = await newHousehold("assistant");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const { data: conv } = await admin.from("assistant_conversations").insert({ household_id: h.householdId, member_id: adult.memberId, title: "[TEST] chat" }).select("id").single();
    await admin.from("assistant_messages").insert({ conversation_id: conv!.id, household_id: h.householdId, role: "user", content: "hello" });
    expect((await adult.client.from("assistant_messages").select("content").eq("conversation_id", conv!.id)).data).toEqual([{ content: "hello" }]);
    expect((await h.owner.client.from("assistant_conversations").select("id").eq("id", conv!.id)).data).toEqual([]);
    expect((await h.owner.client.from("assistant_messages").select("id").eq("conversation_id", conv!.id)).data).toEqual([]);
    expect((await adult.client.from("assistant_messages").insert({ conversation_id: conv!.id, household_id: h.householdId, role: "user", content: "x" } as never)).error).not.toBeNull();
    expect((await adult.client.from("assistant_conversations").update({ pending: null } as never).eq("id", conv!.id)).error).not.toBeNull();
    expect((await adult.client.rpc("assistant_take_request" as never, { p_household_id: h.householdId, p_day: "2026-12-09", p_limit: 5 } as never)).error).not.toBeNull();

    const take = () => admin.rpc("assistant_take_request", { p_household_id: h.householdId, p_day: "2026-12-09", p_limit: 3 }).then((r) => r.data);
    const results = await Promise.all([take(), take(), take(), take(), take()]);
    expect(results.filter(Boolean)).toHaveLength(3);
    await admin.rpc("assistant_add_tokens", { p_household_id: h.householdId, p_day: "2026-12-09", p_in: 120, p_out: 30 });
    expect((await h.owner.client.from("assistant_usage").select("requests,input_tokens,output_tokens").eq("household_id", h.householdId)).data).toEqual([{ requests: 3, input_tokens: 120, output_tokens: 30 }]);
    expect((await adult.client.from("assistant_usage").select("requests").eq("household_id", h.householdId)).data).toEqual([]);

    expect((await adult.client.from("assistant_conversations").delete().eq("id", conv!.id).select("id")).data).toHaveLength(1);
    expect((await admin.from("assistant_messages").select("id").eq("conversation_id", conv!.id)).data).toEqual([]);
  });
});
