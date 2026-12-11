/**
 * OFFLINE ACCEPTANCE TESTS. Run by tests/offline/run.sh against the real Docker Compose stack, installed
 * with the production scripts, on networks with no route to the internet. Tests tagged @after-power run
 * again after the runner kills Docker abruptly (simulated power cut) and starts it again.
 */
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { get as httpGet } from "node:http";
import { Resolver } from "node:dns/promises";
import { createSocket } from "node:dgram";

const DIR = process.env.OFFLINE_DIR!;
const HOST = "familyhub.home.arpa", GW = "10.77.0.10";
const CA = readFileSync(`${DIR}/certs/ca.crt`);
const dc = (args: string, input?: string) => execSync(`docker compose --env-file .env ${args}`, { cwd: DIR, env: { ...process.env, COMPOSE_FILE: "compose.yml:compose.test.yml" }, input, stdio: ["pipe", "pipe", "pipe"], timeout: 300_000 }).toString();
const sql = (q: string) => dc(`exec -T db psql -U postgres -tAq -c ${JSON.stringify(q)}`).trim();
const OWNER = { email: "owner@familyhub.home.arpa", password: "offline-test-password-1" };

/** Every request a page makes must go to this server (no CDNs, fonts, analytics or cloud APIs). */
function watchHosts(ctx: BrowserContext, seen: Set<string>) {
  ctx.on("request", (r) => { const u = new URL(r.url()); if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "ws:" || u.protocol === "wss:") seen.add(u.host); });
  ctx.on("page", (p) => p.on("websocket", (ws) => seen.add(new URL(ws.url()).host)));
}
async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(home|onboarding)/);
}
function tlsGet(path: string, ca?: Buffer): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest({ host: GW, servername: HOST, port: 443, path, headers: { host: HOST }, ca, rejectUnauthorized: true, timeout: 10_000 }, (res) => {
      let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => resolve({ status: res.statusCode!, body }));
    });
    req.on("error", reject); req.end();
  });
}
function sntp(host: string): Promise<{ stratum: number; time: Date }> {
  return new Promise((resolve, reject) => {
    const s = createSocket("udp4"); const pkt = Buffer.alloc(48); pkt[0] = 0x1b;
    const t = setTimeout(() => { s.close(); reject(new Error("no NTP answer")); }, 4000);
    s.once("message", (m) => { clearTimeout(t); s.close(); resolve({ stratum: m[1]!, time: new Date((m.readUInt32BE(40) - 2208988800) * 1000) }); });
    s.send(pkt, 123, host);
  });
}

test.describe.configure({ mode: "serial" });

test("@after-power trusted local HTTPS, local DNS and local time on the sealed network", async () => {
  const health = await tlsGet("/api/health", CA);
  expect(health.status).toBe(200);
  expect(JSON.parse(health.body)).toMatchObject({ status: "ok", database: "ok" });
  // Without the household CA the certificate is (correctly) not trusted.
  await expect(tlsGet("/api/health")).rejects.toThrow(/self-signed|unable to verify|certificate/i);
  // Tablets download the CA over plain HTTP; everything else redirects to HTTPS.
  const caDownload = await new Promise<string>((res, rej) => httpGet({ host: GW, port: 80, path: "/ca.crt", headers: { host: HOST } }, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(b)); }).on("error", rej));
  expect(caDownload.trim()).toBe(CA.toString().trim());
  const redirect = await new Promise<{ status: number; location?: string }>((res, rej) => httpGet({ host: GW, port: 80, path: "/home", headers: { host: HOST } }, (r) => { r.resume(); res({ status: r.statusCode!, location: r.headers.location }); }).on("error", rej));
  expect(redirect).toEqual({ status: 308, location: `https://${HOST}/home` });

  const dns = new Resolver({ timeout: 3000, tries: 1 }); dns.setServers(["10.77.0.53"]);
  expect(await dns.resolve4(HOST)).toEqual([GW]);
  const t0 = Date.now();
  await expect(dns.resolve4("example.com")).rejects.toThrow();   // no upstream: fails fast instead of hanging
  expect(Date.now() - t0).toBeLessThan(3500);

  const ntp = await sntp("10.77.0.123");
  expect(ntp.stratum).toBe(8);
  expect(Math.abs(ntp.time.getTime() - Date.now())).toBeLessThan(5000);
});

test("core household journey works end to end, and every request stays on the server", async ({ browser }) => {
  const seen = new Set<string>();
  const phoneCtx = await browser.newContext(); watchHosts(phoneCtx, seen);
  const page = await phoneCtx.newPage();
  // Local sign-up: no email confirmation (there is no mail server).
  await page.goto("/signup");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/onboarding/);
  await page.getByLabel("Household name").fill("[TEST] Offline Family");
  await page.getByLabel("Your name").fill("Robin");
  await page.getByLabel("Time zone").selectOption("America/New_York");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Go to my dashboard" }).click();
  await page.waitForURL(/\/home/);
  // Fonts are served by this server (no Google Fonts / CDN).
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === "loaded").length; })).toBeGreaterThan(0);

  // A grocery list.
  await page.goto("/lists");
  await page.getByRole("button", { name: "New list" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Groceries");
  await page.getByRole("dialog").getByLabel("Type").selectOption("grocery");
  await page.getByRole("dialog").getByRole("button", { name: "Create list" }).click();
  await page.waitForURL(/\/lists\/[0-9a-f-]{36}$/);
  const listUrl = page.url();
  await page.getByLabel("New item").fill("Milk");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("checkbox", { name: "Tick off Milk" })).toBeVisible();

  // Put the Lists widget on the dashboard the tablet will show.
  const lay = sql("select id || '|' || household_id from public.dashboard_layouts where is_default limit 1").split("|");
  sql(`insert into public.dashboard_widgets (household_id, layout_id, widget_type, col_span, row_span, position) values ('${lay[1]}', '${lay[0]}', 'lists', 4, 4, 99)`);
  // Register a wall tablet (Fully Kiosk-like context) and watch a change arrive live over the local WebSocket.
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Pair a display" }).click();
  await page.getByLabel("Display name").fill("Kitchen");
  await page.getByRole("button", { name: "Create code" }).click();
  const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
  await page.keyboard.press("Escape");
  const tabletCtx = await browser.newContext(); watchHosts(tabletCtx, seen);
  const tablet = await tabletCtx.newPage();
  await tablet.goto("/pair");
  await tablet.getByLabel("Pairing code").fill(code);
  await tablet.getByRole("button", { name: "Pair display" }).click();
  await tablet.waitForURL(/\/display$/);
  // The tablet shows the Lists widget on its dashboard.
  await expect(tablet.getByText("Milk")).toBeVisible();
  await page.goto(listUrl);
  await page.getByLabel("New item").fill("Bread");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(tablet.getByText("Bread")).toBeVisible({ timeout: 20_000 }); // arrives over the local WebSocket, no reload

  // A photo goes into local file storage and comes back.
  await page.goto("/photos");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Photos").setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Add photos" }).click();
  await expect(page.getByTestId("photo")).toHaveCount(1);
  await expect.poll(() => page.getByTestId("photo").locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1);

  // A reminder created by the background worker from a scheduled job shows up in the bell, live.
  const hh = sql("select id from public.households limit 1");
  const cal = sql(`select id from public.calendars where household_id = '${hh}' order by created_at limit 1`);
  const start = new Date(Date.now() + 3 * 60_000).toISOString();
  const ev = sql(`insert into public.calendar_events (household_id, calendar_id, title, starts_at, ends_at, timezone, all_day) values ('${hh}', '${cal}', '[TEST] Dentist', '${start}', '${start}'::timestamptz + interval '1 hour', 'America/New_York', false) returning id`).split("\n")[0];
  sql(`insert into public.event_reminders (event_id, household_id, minutes_before) values ('${ev}', '${hh}', 5)`);
  await expect.poll(() => sql(`select count(*) from public.notifications where household_id = '${hh}' and title like '%[TEST] Dentist%'`), { timeout: 120_000, intervals: [5000] }).toBe("1");

  // Administrator dashboard: every local service healthy, tablet online, worker running.
  await page.goto("/settings/system");
  const checks = page.getByTestId("checks");
  for (const name of ["Database", "Sign-in service", "Data API", "Live updates", "File storage", "Web gateway", "Local DNS", "Time server"]) {
    await expect(checks.locator("li", { hasText: name }).first()).toContainText("OK");
  }
  await expect(checks.locator("li", { hasText: "Background worker" })).toContainText("OK");
  await expect(page.getByTestId("tablets")).toContainText("Kitchen");
  await expect(page.getByTestId("disk-Server data")).toContainText("free of");

  expect([...seen].sort()).toEqual([HOST]);
  await tabletCtx.close(); await phoneCtx.close();
});

test("encrypted backup to the external drive, then restore it", async () => {
  const hh = sql("select id from public.households limit 1");
  const marker = `[TEST] Keep me ${Date.now()}`;
  sql(`insert into public.lists (household_id, name, kind) values ('${hh}', '${marker}', 'todo')`);
  dc("run --rm backup now manual");
  const row = sql("select status || '|' || verified || '|' || coalesce(file_name,'') from public.system_backups order by id desc limit 1").split("|");
  expect(row.slice(0, 2)).toEqual(["succeeded", "true"]);
  const files = readdirSync(`${DIR}/backup-drive`).filter((f) => f.endsWith(".tar.age"));
  expect(files).toContain(row[2]);
  expect(readFileSync(`${DIR}/backup-drive/${row[2]}`).subarray(0, 21).toString()).toBe("age-encryption.org/v1");
  // Readable only with the private key kept off the server.
  expect(readFileSync(`${DIR}/backup-drive/${row[2]}`).includes(Buffer.from(marker))).toBe(false);

  sql(`delete from public.lists where name = '${marker}'`);
  expect(sql(`select count(*) from public.lists where name = '${marker}'`)).toBe("0");
  execSync(`scripts/restore.sh backup-drive/${row[2]} backup-key.txt`, { cwd: DIR, input: "RESTORE\n", env: { ...process.env, COMPOSE_FILE: "compose.yml:compose.test.yml" }, timeout: 300_000 });
  expect(sql(`select count(*) from public.lists where name = '${marker}'`)).toBe("1");
  expect(sql(`select count(*) from public.photos`)).toBe("1");
  expect(existsSync(`${DIR}/data/storage`)).toBe(true);

  // Without the drive's marker file, nothing is written to the (unmounted) folder and the failure is recorded.
  execSync(`mv backup-drive/.familyhub-backup-target backup-drive/.marker-away`, { cwd: DIR });
  expect(() => dc("run --rm backup now manual")).toThrow();
  expect(sql("select status || '|' || error from public.system_backups order by id desc limit 1")).toMatch(/^failed\|Backup drive not connected/);
  execSync(`mv backup-drive/.marker-away backup-drive/.familyhub-backup-target`, { cwd: DIR });
});

test("@after-power the household is back after an abrupt power loss", async ({ browser }) => {
  // Run twice: before, and after run.sh kills Docker (SIGKILL to the daemons and containers) and starts it again.
  const seen = new Set<string>();
  const ctx = await browser.newContext(); watchHosts(ctx, seen);
  const page = await ctx.newPage();
  await signIn(page);
  await page.goto("/lists");
  await expect(page.getByText("Groceries")).toBeVisible();
  await expect(page.getByText(/\[TEST\] Keep me/).first()).toBeVisible();
  await page.goto("/photos");
  await expect(page.getByTestId("photo")).toHaveCount(1);
  expect([...seen].sort()).toEqual([HOST]);
  await ctx.close();
});
