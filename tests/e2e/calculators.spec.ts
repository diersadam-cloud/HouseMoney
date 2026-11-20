import { expect, test } from "@playwright/test";

const SENSITIVE = ["300000", "300,000", "1798", "1,798"];

test.describe("calculators", () => {
  test("payment fixture: $300,000 at 6% for 30 years = $1,798.65, with no financial data leaving the browser", async ({ page }) => {
    const outbound: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("http://127.0.0.1")) return;
      outbound.push(`${r.method()} ${r.url()} ${r.postDataBuffer()?.toString("utf8") ?? ""}`);
    });
    // Capture beacon payloads in the page (Playwright can't read sendBeacon Blob bodies).
    await page.addInitScript(() => {
      const w = window as unknown as { __beacons: string[] };
      w.__beacons = [];
      const orig = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => {
        if (data instanceof Blob) void data.text().then((t) => w.__beacons.push(`${url} ${t}`));
        else w.__beacons.push(`${url} ${String(data)}`);
        return orig(url, data);
      };
    });
    await page.goto("/tools/mortgage-payment");
    const fill = async (label: string | RegExp, v: string) => {
      const f = page.getByLabel(label, { exact: typeof label === "string" });
      await f.fill(v);
    };
    await fill("Home price", "300000");
    await fill("Down payment", "0");
    await fill("Interest rate", "6");
    await page.getByLabel("Loan term").selectOption("360");
    await page.getByText("$ per year", { exact: true }).first().click();
    await fill("Property taxes (per year)", "0");
    await fill("Homeowners insurance (per year)", "0");
    await page.getByText("Skip", { exact: true }).click();
    const results = page.locator("#results");
    await expect(results.getByRole("row", { name: /Principal & interest/ })).toContainText("$1,798.65");
    await expect(results.getByText("Monthly housing payment", { exact: true }).locator("..")).toContainText("$1,798.65");
    await page.waitForTimeout(2500); // allow calculator_completed beacon
    const beaconBodies = await page.evaluate(() => (window as unknown as { __beacons: string[] }).__beacons);
    outbound.push(...beaconBodies);
    const joined = outbound.join("\n");
    for (const s of SENSITIVE) expect(joined, `"${s}" left the browser`).not.toContain(s);
    // Measurement only ever sends {metric, dimension}.
    const beacons = beaconBodies;
    expect(beacons.length).toBeGreaterThan(0);
    for (const line of beacons) {
      const body = JSON.parse(line.slice(line.indexOf("{")));
      expect(Object.keys(body).sort()).toEqual(["dimension", "metric"]);
    }
    expect(page.url()).not.toMatch(/300000|1798/);
  });

  test("zero interest: $120,000 over 120 months = $1,000", async ({ page }) => {
    await page.goto("/tools/mortgage-payment");
    await page.getByLabel("Home price", { exact: true }).fill("120000");
    await page.getByLabel("Down payment", { exact: true }).fill("0");
    await page.getByLabel("Interest rate", { exact: true }).fill("0");
    await page.getByLabel("Loan term").selectOption("120");
    await expect(page.locator("#results").getByRole("row", { name: /Principal & interest/ })).toContainText("$1,000.00");
  });

  test("invalid input shows an accessible error instead of a result", async ({ page }) => {
    await page.goto("/tools/mortgage-payment");
    await page.getByLabel("Home price", { exact: true }).fill("-5");
    await expect(page.locator("#results").getByRole("alert")).toContainText("Purchase price cannot be negative");
    await expect(page.getByLabel("Home price", { exact: true })).toHaveAttribute("aria-invalid", "true");
  });

  test("down payment dollars and percent stay synchronized", async ({ page }) => {
    await page.goto("/tools/mortgage-payment");
    await page.getByLabel("Home price", { exact: true }).fill("400000");
    await page.getByLabel("Percent", { exact: true }).fill("5");
    await page.getByLabel("Down payment", { exact: true }).click();
    await expect(page.getByLabel("Down payment", { exact: true })).toHaveValue("20,000");
    await page.getByLabel("Down payment", { exact: true }).fill("80000");
    await expect(page.getByLabel("Percent", { exact: true })).toHaveValue("20");
  });

  test("cash-to-close fixture totals $49,000 commitment and $44,000 due", async ({ page }) => {
    await page.goto("/tools/cash-to-close");
    await page.getByLabel("Purchase price", { exact: true }).fill("400000");
    await page.getByLabel("Down payment", { exact: true }).fill("40000");
    const feeAmounts = page.getByLabel(/Transaction fees item \d amount/);
    const count = await feeAmounts.count();
    for (let i = 1; i < count; i++) await feeAmounts.nth(i).fill("0");
    await feeAmounts.nth(0).fill("8000");
    const prepaid = page.getByLabel(/Prepaid items item \d amount/);
    await prepaid.nth(0).fill("1800");
    await prepaid.nth(1).fill("0");
    await page.getByLabel("Initial escrow deposit", { exact: true }).fill("1200");
    await page.getByLabel("Seller credits", { exact: true }).fill("2000");
    await page.getByLabel("Earnest money already deposited", { exact: true }).fill("5000");
    const t = page.locator("#results table").first();
    await expect(t.getByRole("row", { name: /Total cash commitment/ })).toContainText("$49,000.00");
    await expect(t.getByRole("row", { name: /additional cash due/i })).toContainText("$44,000.00");
  });

  test("affordability shows an infeasible state rather than a number when debts exceed the ratio", async ({ page }) => {
    await page.goto("/tools/affordability");
    await page.getByLabel("Gross annual income", { exact: true }).fill("60000");
    await page.getByLabel("Monthly debt payments", { exact: true }).fill("2000");
    await expect(page.getByText("No price fits these assumptions")).toBeVisible();
    await expect(page.getByText("Illustrative budget estimate").first()).toBeVisible();
  });

  test("print report includes inputs, results, assumptions, version, and limitations", async ({ page }) => {
    await page.goto("/tools/mortgage-payment");
    await page.emulateMedia({ media: "print" });
    const report = page.locator("section.print-only");
    await expect(report).toBeVisible();
    await expect(report).toContainText("Your inputs");
    await expect(report).toContainText("Results");
    await expect(report).toContainText("Assumptions");
    await expect(report).toContainText("Limitations");
    await expect(report).toContainText(/Calculation engine v\d+\.\d+\.\d+/);
    await expect(page.locator("header[data-site-header]")).toBeHidden();
  });

  test("sponsor content never appears inside calculator pages", async ({ page }) => {
    for (const p of ["/tools/mortgage-payment", "/tools/affordability", "/tools/cash-to-close"]) {
      await page.goto(p);
      await expect(page.locator("[data-sponsor-unit]")).toHaveCount(0);
    }
  });
});
