import { describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold } from "./helpers";

describe("photos", () => {
  it("rows come only from the server; uploaders edit their own; admins edit all; other households see nothing", async () => {
    const h = await newHousehold("photos");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const other = await newHousehold("photos-other");
    const row = (by: string) => ({ household_id: h.householdId, file_path: `${h.householdId}/photos/test-${crypto.randomUUID()}.jpg`, mime_type: "image/jpeg", size_bytes: 10, uploaded_by_member: by });
    expect((await teen.client.from("photos").insert(row(teen.memberId) as never)).error).not.toBeNull();
    const { data: mine } = await admin.from("photos").insert(row(teen.memberId)).select("id").single();
    const { data: owners } = await admin.from("photos").insert(row(h.ownerMemberId)).select("id").single();

    const upd = async (c: typeof adult.client, id: string) => (await c.from("photos").update({ caption: "x" }).eq("id", id).select("id")).data?.length ?? 0;
    // Teens can add photos and edit their own; adults and admins (photos:delete) can edit any.
    expect(await upd(teen.client, mine!.id)).toBe(1);
    expect(await upd(teen.client, owners!.id)).toBe(0);
    expect(await upd(adult.client, owners!.id)).toBe(1);
    expect(await upd(h.owner.client, mine!.id)).toBe(1);
    expect((await teen.client.from("photos").update({ file_path: "elsewhere" } as never).eq("id", mine!.id)).error).not.toBeNull();
    expect((await teen.client.from("photos").select("id").eq("household_id", h.householdId)).data).toHaveLength(2);
    expect((await other.owner.client.from("photos").select("id").eq("household_id", h.householdId)).data).toEqual([]);
    expect((await teen.client.from("photos").delete().eq("id", owners!.id).select("id")).data).toEqual([]);
    expect((await teen.client.from("photos").delete().eq("id", mine!.id).select("id")).data).toHaveLength(1);
  });
});
