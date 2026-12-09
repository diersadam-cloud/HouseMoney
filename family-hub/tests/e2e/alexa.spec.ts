import { test, expect, makeHousehold, login } from "./fixtures";

const REDIRECT = process.env.ALEXA_REDIRECT_URIS!.split(",")[0]!;

test("Alexa account linking: consent, code, token exchange; unsigned skill requests are refused", async ({ page, request }) => {
  test.skip(!process.env.ALEXA_CLIENT_ID, "Alexa settings not in .env.local");
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  // Amazon's redirect target is intercepted so the test never leaves the machine.
  let landed: URL | null = null;
  await page.route(`${new URL(REDIRECT).origin}/**`, (route) => { landed = new URL(route.request().url()); return route.fulfill({ status: 200, body: "ok" }); });

  const q = new URLSearchParams({ client_id: process.env.ALEXA_CLIENT_ID!, response_type: "code", redirect_uri: REDIRECT, state: "xyz-123", scope: "family" });
  await page.goto(`/oauth/alexa/authorize?${q}`);
  await expect(page.getByRole("heading", { name: "Link Alexa to Family Hub?" })).toBeVisible();
  await expect(page.getByText("private events are never read aloud")).toBeVisible();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect.poll(() => landed?.searchParams.get("state")).toBe("xyz-123");
  const code = landed!.searchParams.get("code")!;
  expect(code).toMatch(/^fhc_/);

  const basic = Buffer.from(`${process.env.ALEXA_CLIENT_ID}:${process.env.ALEXA_CLIENT_SECRET}`).toString("base64");
  const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const headers = { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${basic}` };
  expect((await request.post("/api/alexa/token", { headers: { ...headers, authorization: "Basic Zm9vOmJhcg==" }, data: form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT }) })).status()).toBe(401);
  const tok = await request.post("/api/alexa/token", { headers, data: form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT }) });
  expect(tok.status()).toBe(200);
  const json = await tok.json();
  expect(json).toMatchObject({ token_type: "bearer", expires_in: 3600 });
  expect(json.access_token).toMatch(/^fha_/);
  // Reusing the code fails.
  expect((await request.post("/api/alexa/token", { headers, data: form({ grant_type: "authorization_code", code, redirect_uri: REDIRECT }) })).status()).toBe(400);

  // The skill endpoint refuses anything not signed by Amazon.
  const fake = await request.post("/api/alexa", { data: { version: "1.0", context: { System: { application: { applicationId: process.env.ALEXA_SKILL_ID }, user: { accessToken: json.access_token } } }, request: { type: "LaunchRequest", timestamp: new Date().toISOString() } } });
  expect(fake.status()).toBe(400);

  // The link appears in Settings and can be removed.
  await page.goto("/settings/integrations");
  const card = page.getByTestId("alexa-card");
  await expect(card).toContainText("Jordan");
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Unlink" }).click();
  await expect(card).toContainText("No Echo accounts linked yet");
});
