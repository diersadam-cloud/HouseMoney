import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";
import { exchangeCode, issueCode, refreshTokens, resolveAccessToken } from "@/lib/alexa/oauth";
import { handleAlexa, type AlexaEnvelope } from "@/lib/alexa/skill";

const REDIRECT = "https://pitangui.amazon.com/api/skill/link/TEST";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date());
const req = (token: string | null, intent?: string, slots: Record<string, string> = {}): AlexaEnvelope => ({
  version: "1.0",
  context: { System: { application: { applicationId: "amzn1.ask.skill.test" }, user: token ? { accessToken: token } : {} } },
  request: intent ? { type: "IntentRequest", timestamp: new Date().toISOString(), intent: { name: intent, slots: Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, { value: v }])) } } : { type: "LaunchRequest", timestamp: new Date().toISOString() },
});
const speech = (r: object) => (r as { response: { outputSpeech?: { text: string } } }).response.outputSpeech?.text ?? "";

describe("Alexa account linking and skill", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let ownerToken = "", teenToken = "", guestToken = "";
  const link = async (memberId: string, userId: string) => {
    const code = await issueCode(admin, { householdId: h.householdId, memberId, userId, redirectUri: REDIRECT });
    return exchangeCode(admin, code, REDIRECT);
  };

  beforeAll(async () => {
    h = await newHousehold("alexa");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    ownerToken = (await link(h.ownerMemberId, h.owner.id)).access_token;
    teenToken = (await link(teen.memberId, teen.id)).access_token;
    guestToken = (await link(guest.memberId, guest.id)).access_token;
    await h.owner.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery" });
  });

  it("codes are single use and bound to their redirect; refresh tokens rotate; unlinking revokes everything", async () => {
    const code = await issueCode(admin, { householdId: h.householdId, memberId: h.ownerMemberId, userId: h.owner.id, redirectUri: REDIRECT });
    await expect(exchangeCode(admin, code, "https://evil.example.com/cb")).rejects.toThrow(/invalid/);
    const t = await exchangeCode(admin, code, REDIRECT);
    await expect(exchangeCode(admin, code, REDIRECT)).rejects.toThrow(/invalid|used/);
    const t2 = await refreshTokens(admin, t.refresh_token);
    await expect(refreshTokens(admin, t.refresh_token)).rejects.toThrow(/invalid/); // rotated
    expect(await resolveAccessToken(admin, t2.access_token)).not.toBeNull();
    const linkId = (await resolveAccessToken(admin, t2.access_token))!.linkId;
    expect((await teen.client.rpc("revoke_alexa_link", { p_link_id: linkId })).error).not.toBeNull(); // not theirs
    expect((await h.owner.client.rpc("revoke_alexa_link", { p_link_id: linkId })).error).toBeNull();
    expect(await resolveAccessToken(admin, t2.access_token)).toBeNull();
    await expect(refreshTokens(admin, t2.refresh_token)).rejects.toThrow(/invalid/);
    // Tokens and codes are unreachable through the API.
    expect((await h.owner.client.from("alexa_tokens").select("token_hash")).error).not.toBeNull();
    expect((await h.owner.client.from("alexa_auth_codes").select("code_hash")).error).not.toBeNull();
  });

  it("unlinked requests get a link card; launch greets the linked person", async () => {
    const r = await handleAlexa(req(null), admin) as { response: { card?: { type: string } } };
    expect(r.response.card?.type).toBe("LinkAccount");
    expect(speech(await handleAlexa(req(ownerToken), admin))).toMatch(/^Hi Owner/);
  });

  it("lists: add (deduplicated) and read; guests can read but not add", async () => {
    expect(speech(await handleAlexa(req(teenToken, "AddToListIntent", { item: "milk" }), admin))).toBe("Added milk to Groceries.");
    await handleAlexa(req(ownerToken, "AddToListIntent", { item: "Milk", list: "grocery" }), admin);
    expect(speech(await handleAlexa(req(ownerToken, "ReadListIntent", { list: "groceries" }), admin))).toBe("On Groceries: Milk.");
    expect(speech(await handleAlexa(req(guestToken, "ReadListIntent", {}), admin))).toBe("On Groceries: Milk.");
    expect(speech(await handleAlexa(req(guestToken, "AddToListIntent", { item: "chips" }), admin))).toMatch(/isn't allowed/);
  });

  it("chores: lists mine, marks one done (pending approval for a teen), and won't double-mark", async () => {
    await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "Feed the dog", assignee_member_id: teen.memberId, frequency: "daily", start_date: today(), points: 2 });
    expect(speech(await handleAlexa(req(teenToken, "ChoresIntent"), admin))).toBe("You still have Feed the dog.");
    expect(speech(await handleAlexa(req(teenToken, "CompleteChoreIntent", { chore: "feed the dog" }), admin))).toBe("Marked Feed the dog done. A grown-up will check it.");
    expect(speech(await handleAlexa(req(teenToken, "CompleteChoreIntent", { chore: "dog" }), admin))).toBe("Feed the dog is already done today.");
    const { data } = await admin.from("chore_completions").select("member_id,status").eq("household_id", h.householdId);
    expect(data).toEqual([{ member_id: teen.memberId, status: "pending" }]);
  });

  it("agenda reads shared events only; never private ones", async () => {
    const { data: cal } = await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).limit(1).single();
    const start = new Date(Date.now() + 3 * 3600_000);
    // Keep the test independent of the time of day: only assert on presence.
    for (const [title, visibility] of [["Soccer practice", "default"], ["Therapy", "private"]] as const) {
      await h.owner.client.from("calendar_events").insert({ household_id: h.householdId, calendar_id: cal!.id, title, visibility, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600_000).toISOString(), timezone: "America/New_York", created_by_member: h.ownerMemberId });
    }
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(start);
    const text = speech(await handleAlexa(req(ownerToken, "AgendaIntent", { day }), admin));
    expect(text).toMatch(/Soccer practice/);
    expect(text).not.toMatch(/Therapy/);
  });

  it("meals and announcements use the same data and delivery as the app", async () => {
    await h.owner.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: today(), slot: "dinner", title: "Taco night" });
    expect(speech(await handleAlexa(req(teenToken, "MealIntent", { day: today() }), admin))).toBe("Dinner is Taco night.");
    const d = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    await h.owner.client.from("devices").update({ room: "Kitchen" }).eq("id", d.deviceId);
    expect(speech(await handleAlexa(req(teenToken, "AnnounceRoomIntent", { room: "kitchen", message: "dinner is ready" }), admin))).toBe("Announcing on one display.");
    const { data: a } = await admin.from("announcements").select("text,created_by_member, announcement_deliveries(device_id)").eq("household_id", h.householdId).single();
    expect(a).toMatchObject({ text: "dinner is ready", created_by_member: teen.memberId, announcement_deliveries: [{ device_id: d.deviceId }] });
    expect(speech(await handleAlexa(req(guestToken, "AnnounceIntent", { message: "hi" }), admin))).toMatch(/isn't allowed/);
  });
});
