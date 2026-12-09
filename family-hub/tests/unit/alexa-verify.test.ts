import { beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSign } from "node:crypto";
import { AlexaVerificationError, validCertUrl, verifyAlexaRequest } from "@/lib/alexa/verify";

// A throwaway CA and a leaf for echo-api.amazon.com, made with openssl, stand in for Amazon's.
let caPem = "", chainPem = "", leafKey = "", otherLeafPem = "";
beforeAll(() => {
  const d = mkdtempSync(join(tmpdir(), "alexa-"));
  const ossl = (...a: string[]) => execFileSync("openssl", a, { cwd: d, stdio: "pipe" });
  ossl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=Test Root CA");
  const leaf = (name: string, san: string) => {
    ossl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", `${name}.key`, "-out", `${name}.csr`, "-subj", `/CN=${san}`);
    writeFileSync(join(d, `${name}.ext`), `subjectAltName=DNS:${san}\n`);
    ossl("x509", "-req", "-in", `${name}.csr`, "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", `${name}.pem`, "-days", "1", "-extfile", `${name}.ext`);
  };
  leaf("leaf", "echo-api.amazon.com");
  leaf("other", "evil.example.com");
  caPem = readFileSync(join(d, "ca.pem"), "utf8");
  chainPem = readFileSync(join(d, "leaf.pem"), "utf8") + caPem;
  otherLeafPem = readFileSync(join(d, "other.pem"), "utf8") + caPem;
  leafKey = readFileSync(join(d, "leaf.key"), "utf8");
});

const URL_OK = "https://s3.amazonaws.com/echo.api/echo-api-cert.pem";
const body = (ts = new Date().toISOString()) => JSON.stringify({ version: "1.0", request: { type: "LaunchRequest", timestamp: ts } });
const sign = (b: string, key = leafKey) => createSign("sha256").update(b).sign(key, "base64");
const deps = (pem: string) => ({ roots: [caPem], fetcher: (async () => new Response(pem)) as unknown as typeof fetch });

describe("Alexa request verification", () => {
  it("accepts only Amazon's certificate URL shape", () => {
    expect(validCertUrl(URL_OK)).toBe(true);
    expect(validCertUrl("https://s3.amazonaws.com:443/echo.api/../echo.api/echo-api-cert.pem")).toBe(true);
    expect(validCertUrl("https://S3.AMAZONAWS.COM/echo.api/x.pem")).toBe(true);
    expect(validCertUrl("http://s3.amazonaws.com/echo.api/x.pem")).toBe(false);
    expect(validCertUrl("https://s3.amazonaws.com/EcHo.aPi/x.pem")).toBe(false);
    expect(validCertUrl("https://s3.amazonaws.com/invalid.path/x.pem")).toBe(false);
    expect(validCertUrl("https://s3.amazonaws.com:563/echo.api/x.pem")).toBe(false);
    expect(validCertUrl("https://notamazon.com/echo.api/x.pem")).toBe(false);
    expect(validCertUrl("https://s3.amazonaws.com/echo.api/../evil/x.pem")).toBe(false);
  });

  it("verifies a correctly signed, fresh request with a valid chain", async () => {
    const b = body();
    await expect(verifyAlexaRequest(b, { certUrl: URL_OK, signature256: sign(b) }, deps(chainPem))).resolves.toBeUndefined();
  });

  it("rejects tampering, wrong certificate names, untrusted chains and stale requests", async () => {
    const b = body();
    await expect(verifyAlexaRequest(b.replace("LaunchRequest", "IntentRequest"), { certUrl: URL_OK, signature256: sign(b) }, deps(chainPem))).rejects.toThrow(/signature/);
    await expect(verifyAlexaRequest(b, { certUrl: `${URL_OK}?2`, signature256: sign(b) }, deps(otherLeafPem))).rejects.toThrow(/echo-api.amazon.com/);
    await expect(verifyAlexaRequest(b, { certUrl: `${URL_OK}?3`, signature256: sign(b) }, { ...deps(chainPem), roots: [] })).rejects.toThrow(/trusted root/);
    const old = body(new Date(Date.now() - 10 * 60_000).toISOString());
    await expect(verifyAlexaRequest(old, { certUrl: `${URL_OK}?4`, signature256: sign(old) }, deps(chainPem))).rejects.toThrow(/too old/);
    await expect(verifyAlexaRequest(b, { certUrl: "https://evil.com/echo.api/x.pem", signature256: sign(b) }, deps(chainPem))).rejects.toBeInstanceOf(AlexaVerificationError);
    await expect(verifyAlexaRequest(b, { certUrl: URL_OK, signature256: null }, deps(chainPem))).rejects.toThrow(/missing signature/);
  });
});
