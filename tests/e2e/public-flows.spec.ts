import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { sinkMessagesTo } from "./helpers";

test.describe("public routes", () => {
  const routes = ["/", "/start-here", "/tools", "/tools/mortgage-payment", "/tools/affordability", "/tools/cash-to-close", "/learn", "/learn/what-your-mortgage-payment-includes", "/videos", "/videos/demo-episode-what-is-escrow", "/about", "/editorial-policy", "/advertise", "/privacy", "/terms", "/disclosures", "/unsubscribe"];
  for (const r of routes) {
    test(`${r} renders with security headers`, async ({ page }) => {
      const res = await page.goto(r);
      expect(res?.status()).toBe(200);
      const h = res!.headers();
      expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(h["x-content-type-options"]).toBe("nosniff");
      await expect(page.locator("h1").first()).toBeVisible();
    });
  }

  test("unknown guide returns 404", async ({ page }) => {
    const res = await page.goto("/learn/does-not-exist");
    expect(res?.status()).toBe(404);
  });

  test("search finds published guides and has an empty state", async ({ page }) => {
    await page.goto("/learn?q=escrow");
    await expect(page.getByRole("link", { name: "Why escrow payments can change" })).toBeVisible();
    await page.goto("/learn?q=xylophoneunicorn");
    await expect(page.getByText("No matches")).toBeVisible();
  });

  test("homepage sponsor unit is labeled adjacent to the creative and links via the server redirect", async ({ page }) => {
    await page.goto("/");
    const unit = page.locator("[data-sponsor-unit]");
    await expect(unit).toContainText("Sponsored by Demo Sponsor (fixture)");
    const link = unit.getByRole("link", { name: /Visit/ });
    await expect(link).toHaveAttribute("rel", /sponsored/);
    await expect(link).toHaveAttribute("href", /^\/go\/[0-9a-f-]{36}$/);
  });

  test("video player loads nothing from YouTube until activated", async ({ page }) => {
    const yt: string[] = [];
    page.on("request", (r) => {
      if (/youtube|ytimg|google/.test(r.url())) yt.push(r.url());
    });
    await page.goto("/videos/demo-episode-what-is-escrow");
    await expect(page.getByRole("button", { name: /Play episode/ })).toBeVisible();
    expect(yt).toEqual([]);
    await page.getByRole("button", { name: /Play episode/ }).click();
    await expect(page.locator("iframe[src*='youtube-nocookie.com/embed/DEMOvideo01']")).toHaveCount(1);
  });
});

test.describe("newsletter double opt-in", () => {
  test("subscribe → confirmation email → confirm → unsubscribe", async ({ page }) => {
    const email = `e2e-${randomUUID().slice(0, 8)}@test.example`;
    await page.goto("/start-here");
    await page.waitForTimeout(2600); // bot-friction minimum fill time
    const form = page.locator("form").filter({ has: page.getByLabel("Email address", { exact: true }) }).first();
    await form.getByRole("button", { name: "Subscribe" }).click();
    await expect(form.getByText("Enter a valid email address").first()).toBeVisible();
    await form.getByLabel("Email address", { exact: true }).fill(email);
    await form.getByRole("button", { name: "Subscribe" }).click();
    await expect(page.getByText("Check the box to confirm you want the newsletter.")).toBeVisible();
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "Subscribe" }).click();
    await expect(page.getByText("Check your inbox")).toBeVisible();

    await expect.poll(() => sinkMessagesTo(email).length, { timeout: 15000 }).toBe(1);
    const msg = sinkMessagesTo(email)[0]!;
    expect(msg.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const confirmUrl = msg.text.match(/https?:\/\/\S+\/newsletter\/confirm\?token=\S+/)![0];
    const unsubUrl = msg.text.match(/https?:\/\/\S+\/unsubscribe\?token=\S+/)![0];

    // Visiting the link alone (as a link scanner would) does not confirm.
    await page.goto(new URL(confirmUrl).pathname + new URL(confirmUrl).search);
    await page.getByRole("button", { name: "Yes, subscribe me" }).click();
    await expect(page.getByText("You're subscribed")).toBeVisible();

    // A repeat subscribe for an active address shows the same neutral message and sends nothing.
    await page.goto("/start-here");
    await page.waitForTimeout(2600);
    const f2 = page.locator("form").filter({ has: page.getByLabel("Email address", { exact: true }) }).first();
    await f2.getByLabel("Email address", { exact: true }).fill(email);
    await f2.getByRole("checkbox").check();
    await f2.getByRole("button", { name: "Subscribe" }).click();
    await expect(page.getByText("Check your inbox")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(sinkMessagesTo(email)).toHaveLength(1);

    await page.goto(new URL(unsubUrl).pathname + new URL(unsubUrl).search);
    await page.getByRole("button", { name: "Unsubscribe me" }).click();
    await expect(page.getByText("You're unsubscribed")).toBeVisible();
  });

  test("unsubscribe by email gives a neutral response", async ({ page }) => {
    await page.goto("/unsubscribe");
    await page.getByLabel("Email address to unsubscribe").fill(`never-${randomUUID().slice(0, 6)}@test.example`);
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(page.getByText(/won't receive the House Money newsletter/)).toBeVisible();
  });
});

test.describe("advertiser inquiry", () => {
  test("validates, saves, and confirms without subscribing anyone", async ({ page }) => {
    await page.goto("/advertise");
    await page.waitForTimeout(2600);
    await page.getByRole("button", { name: "Send inquiry" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await page.getByLabel("Company", { exact: true }).fill("E2E Test Co");
    await page.getByLabel("Your name").fill("Pat Tester");
    await page.getByLabel("Work email").fill("pat@e2e.example");
    await page.getByLabel("Website placement").check();
    await page.getByLabel("Tell us about your goals").fill("We'd like to sponsor an episode about closing costs next quarter.");
    await page.getByRole("button", { name: "Send inquiry" }).click();
    await expect(page.getByText("Inquiry received")).toBeVisible();
  });
});
