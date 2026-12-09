import { test, expect, makeHousehold, login, admin } from "./fixtures";

const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

test("add a warranty with a PDF, open it, see the reminder, replace and delete", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/house");
  await page.getByRole("link", { name: "Documents & warranties" }).click();
  await page.getByRole("button", { name: "Add document" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Title").fill("[TEST] Dishwasher warranty");
  await dlg.getByLabel("Item or person").fill("Dishwasher");
  const soon = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
  await dlg.getByLabel("Ends or expires on").fill(soon);
  await dlg.getByLabel("File").setInputFiles({ name: "../../warranty card.pdf", mimeType: "application/pdf", buffer: pdf });
  await dlg.getByRole("button", { name: "Add document" }).click();
  await expect(dlg).toBeHidden();
  const card = page.getByTestId("doc-[TEST] Dishwasher warranty");
  await expect(card).toContainText("Warranty until");
  await expect(page.getByText("Ending soon")).toBeVisible();

  const { data: row } = await admin.from("documents").select("id,file_path,file_name,mime_type").eq("household_id", h.householdId).single();
  expect(row).toMatchObject({ file_name: "warranty card.pdf", mime_type: "application/pdf" });
  expect(row!.file_path).toMatch(new RegExp(`^${h.householdId}/documents/${row!.id}-[0-9a-f]{8}\\.pdf$`));

  const res = await page.request.get(`/api/documents/${row!.id}?download=1`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain('attachment; filename="warranty card.pdf"');
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // A disguised HTML file is refused.
  await card.getByRole("button", { name: "Edit" }).click();
  await dlg.getByLabel(/Replace file/).setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script>") });
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg.getByText("Upload a PDF or a photo (JPEG, PNG or WebP).")).toBeVisible();
  // A real PNG replaces the PDF and the old object is removed.
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");
  await dlg.getByLabel(/Replace file/).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(dlg).toBeHidden();
  await expect(card.getByRole("link", { name: /Open PNG/ })).toBeVisible();
  const { data: list } = await admin.storage.from("household-files").list(`${h.householdId}/documents`);
  expect(list!.map((o) => o.name)).toEqual([expect.stringMatching(/\.png$/)]);

  // Owner exports: details in JSON, files in a ZIP.
  const exp = await (await page.request.get("/api/export")).json();
  expect(exp.documents).toEqual([expect.objectContaining({ id: row!.id, file_name: "photo.png" })]);
  const zip = await page.request.get("/api/export/files");
  expect(zip.headers()["content-type"]).toBe("application/zip");
  const { unzipSync } = await import("fflate");
  const entries = unzipSync(new Uint8Array(await zip.body()));
  expect(Object.keys(entries).sort()).toEqual(["README.txt", `files/${row!.id}-photo.png`]);
  expect(Buffer.from(entries[`files/${row!.id}-photo.png`]!).equals(png)).toBe(true);

  // Another household can't fetch it.
  const other = await makeHousehold();
  const ctx2 = await page.context().browser()!.newContext();
  const p2 = await ctx2.newPage();
  await login(p2, other.email, other.password);
  expect((await p2.request.get(`/api/documents/${row!.id}`)).status()).toBe(404);
  await ctx2.close();

  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "Delete [TEST] Dishwasher warranty" }).click();
  await expect(card).toBeHidden();
  const { data: after } = await admin.storage.from("household-files").list(`${h.householdId}/documents`);
  expect(after).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
