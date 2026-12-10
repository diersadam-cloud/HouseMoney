import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSocket, type Socket } from "node:dgram";
import { sntpQuery } from "@/lib/system/health";
import { fingerprint, normalizeMessage } from "@/lib/system/errors";

describe("SNTP client", () => {
  let server: Socket; let port = 0;
  beforeAll(async () => {
    // TEST DOUBLE: a tiny NTP responder that answers with a fixed time at stratum 8 (like chrony's "local stratum 8").
    server = createSocket("udp4");
    server.on("message", (msg, rinfo) => {
      const r = Buffer.alloc(48); r[0] = 0x1c; r[1] = 8;
      const t = Date.UTC(2026, 11, 10, 12, 0, 0) / 1000 + 2208988800;
      r.writeUInt32BE(t, 40); r.writeUInt32BE(0x80000000, 44);
      server.send(r, rinfo.port, rinfo.address);
      void msg;
    });
    await new Promise<void>((res) => server.bind(0, "127.0.0.1", () => res()));
    port = server.address().port;
  });
  afterAll(() => server.close());
  it("reads the server time and stratum", async () => {
    const r = await sntpQuery("127.0.0.1", port);
    expect(r.stratum).toBe(8);
    expect(r.serverTime.toISOString()).toBe("2026-12-10T12:00:00.500Z");
  });
  it("times out when nothing answers", async () => {
    await expect(sntpQuery("127.0.0.1", 9, 300)).rejects.toThrow();
  });
});

describe("error fingerprints", () => {
  it("groups repeats that differ only in ids and numbers", () => {
    expect(normalizeMessage("Event 1d6f0c3e-1111-4222-8333-944455556666 failed after 3 tries")).toBe("Event <id> failed after <n> tries");
    expect(fingerprint("server", "Timeout after 5000ms")).toBe(fingerprint("server", "Timeout after 8000ms"));
    expect(fingerprint("server", "A")).not.toBe(fingerprint("client", "A"));
  });
});
