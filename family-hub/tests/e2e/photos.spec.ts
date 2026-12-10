import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

test("upload photos (location removed) and show them as a display's photo frame", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  // Two real, decodable images made by the browser; the JPEG gets a fake EXIF block with a location.
  await page.goto("/photos");
  const made = await page.evaluate(async () => {
    const mk = async (color: string, type: string) => {
      const c = document.createElement("canvas"); c.width = 64; c.height = 48;
      const g = c.getContext("2d")!; g.fillStyle = color; g.fillRect(0, 0, 64, 48);
      return Array.from(new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, 0.9))).arrayBuffer()));
    };
    return { jpeg: await mk("#c0392b", "image/jpeg"), png: await mk("#2e86c1", "image/png") };
  });
  const exifPayload = Buffer.from("Exif\0\0GPSLatitude 51.5007N GPSLongitude 0.1246W", "latin1");
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exifPayload.length + 2) >> 8, (exifPayload.length + 2) & 0xff]), exifPayload]);
  const jpeg = Buffer.concat([Buffer.from(made.jpeg.slice(0, 2)), app1, Buffer.from(made.jpeg.slice(2))]);

  await page.getByLabel("Photos").setInputFiles([
    { name: "beach.jpg", mimeType: "image/jpeg", buffer: jpeg },
    { name: "garden.png", mimeType: "image/png", buffer: Buffer.from(made.png) },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
  ]);
  await page.getByLabel("Caption").fill("[TEST] Summer");
  await page.getByRole("button", { name: "Add photos" }).click();
  await expect(page.getByText(/Added 2 photos\. Skipped: notes\.txt \(not a JPEG, PNG or WebP photo\)/)).toBeVisible();
  await expect(page.getByTestId("photo")).toHaveCount(2);

  const { data: rows } = await admin.from("photos").select("id,file_path,mime_type").eq("household_id", h.householdId);
  const jpgRow = rows!.find((r) => r.mime_type === "image/jpeg")!;
  const stored = Buffer.from(await (await admin.storage.from("household-files").download(jpgRow.file_path)).data!.arrayBuffer());
  expect(stored.toString("latin1")).not.toContain("GPS");
  expect(stored.length).toBe(jpeg.length - app1.length);

  // A display set to the photo frame after 1 idle minute, 5 s per photo.
  const { screen } = await pairDisplay(page, browser);
  await admin.from("devices").update({ settings: { screensaverAfterMinutes: 1, screensaverPhotos: true, photoSeconds: 5 } }).eq("household_id", h.householdId);
  await screen.clock.install();
  await screen.reload();
  await screen.waitForLoadState("networkidle"); // hydrated: the idle timer is running
  const frame = screen.getByTestId("photo-frame");
  // Under load the idle timer can start a little late; advance the fake clock until the screensaver starts.
  await expect(async () => { await screen.clock.fastForward("01:10"); await expect(frame).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 30_000 });
  const img = frame.locator("img[data-photo-id]");
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(64);
  const first = await img.getAttribute("data-photo-id");
  await expect(frame).toContainText("[TEST] Summer");
  await screen.clock.fastForward("00:06");
  await expect.poll(() => img.getAttribute("data-photo-id")).not.toBe(first);
  await screen.getByRole("button", { name: "Wake screen" }).click();
  await expect(frame).toBeHidden();

  // Taking a photo off the frame, then deleting the other.
  await page.goto("/photos");
  await page.getByTestId("photo").first().getByLabel("On the photo frame").uncheck();
  await expect.poll(async () => (await admin.from("photos").select("id").eq("household_id", h.householdId).eq("on_frame", true)).data?.length).toBe(1);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("photo").first().getByRole("button", { name: "Delete photo" }).click();
  await expect(page.getByTestId("photo")).toHaveCount(1);
  const { data: left } = await admin.storage.from("household-files").list(`${h.householdId}/photos`);
  expect(left).toHaveLength(1);
  const zip = await page.request.get("/api/export/files");
  const { unzipSync } = await import("fflate");
  const remaining = (await admin.from("photos").select("id,mime_type").eq("household_id", h.householdId)).data!;
  expect(Object.keys(unzipSync(new Uint8Array(await zip.body()))).sort()).toEqual(["README.txt", `photos/${remaining[0]!.id}.${remaining[0]!.mime_type === "image/png" ? "png" : "jpg"}`]);
  expect((await (await page.request.get("/api/export")).json()).photos).toHaveLength(1);
  expect(consoleErrors).toEqual([]);
});
