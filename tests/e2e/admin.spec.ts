import { expect, test } from "@playwright/test";
import { demoUser, staffLogin, totp } from "./helpers";

test.describe("staff access", () => {
  test("anonymous visitors are sent to sign in; private pages are no-store and noindex", async ({ page }) => {
    for (const p of ["/admin", "/admin/content", "/admin/inquiries", "/admin/sponsors"]) {
      const res = await page.goto(p);
      expect(page.url()).toContain("/admin/login");
      expect(res?.headers()["cache-control"]).toMatch(/no-store/);
      expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    }
    const r = await page.request.get("/admin/export/subscribers", { maxRedirects: 0 });
    expect(r.status()).toBe(403);
  });

  test("password alone isn't enough: MFA is required before any staff page", async ({ page }) => {
    const u = demoUser("editor");
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(u.email);
    await page.getByLabel("Password").fill(u.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/admin\/mfa/);
    await page.goto("/admin/content");
    expect(page.url()).toContain("/admin/mfa");
    await page.getByLabel("Authentication code").fill("000000");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByText("That code didn't work")).toBeVisible();
    await page.getByLabel("Authentication code").fill(totp(u.totpSecret));
    await page.getByRole("button", { name: "Verify" }).click();
    await page.waitForURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible();
  });

  test("wrong password gives a generic error", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(demoUser("editor").email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/Email or password is incorrect/)).toBeVisible();
  });

  test("editor edits a published guide: live page unchanged until republished; preview is private", async ({ page, browser }) => {
    await staffLogin(page, "editor");
    await page.goto("/admin/content?status=published&kind=article");
    const row = page.locator("tbody tr").first();
    const slug = (await row.locator(".font-mono").innerText()).trim();
    const liveTitle = (await row.getByRole("link").innerText()).trim();
    await row.getByRole("link").click();
    await page.getByLabel("Title", { exact: true }).fill("DTI explained (draft edit)");
    await page.getByRole("button", { name: "Save as new revision" }).click();
    await expect(page.getByText(/Saved as revision/)).toBeVisible();
    const previewUrl = page.url() + "/preview";

    const anon = await browser.newPage();
    await anon.goto(`/learn/${slug}`);
    await expect(anon.locator("h1")).toHaveText(liveTitle);
    await anon.goto(previewUrl);
    expect(anon.url()).toContain("/admin/login");
    await anon.goto("/learn?q=draft%20edit");
    await expect(anon.getByText("No matches")).toBeVisible();
    await anon.close();

    await page.goto(previewUrl);
    await expect(page.getByText(/Private preview/)).toBeVisible();
    await expect(page.locator("h1")).toHaveText("DTI explained (draft edit)");
  });

  test("editor sees inquiries but not subscriber or audit pages", async ({ page }) => {
    await staffLogin(page, "editor");
    await page.goto("/admin/inquiries");
    await expect(page.getByRole("heading", { name: "Advertiser inquiries" })).toBeVisible();
    await page.goto("/admin/subscribers");
    await expect(page).toHaveURL(/denied=subscribers\.view/);
    await page.goto("/admin/audit");
    await expect(page).toHaveURL(/denied=audit\.view/);
  });

  test("owner can view audit history, reports, and the launch checklist", async ({ page }) => {
    await staffLogin(page, "owner");
    await page.goto("/admin/audit");
    await expect(page.getByText("content.published").first()).toBeVisible();
    await page.goto("/admin/settings");
    await expect(page.getByText("Legal notices approved by counsel")).toBeVisible();
    await page.goto("/admin/reports");
    await expect(page.getByRole("heading", { name: "Definitions & limitations" })).toBeVisible();
  });
});
