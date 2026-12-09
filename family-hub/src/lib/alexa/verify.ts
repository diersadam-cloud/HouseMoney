import { X509Certificate, verify as cryptoVerify } from "node:crypto";
import { rootCertificates } from "node:tls";

/**
 * Verifies that a request really comes from Alexa, per Amazon's rules for custom skills
 * hosted as web services: certificate URL shape, certificate validity and name, chain to
 * a trusted root, SHA-256 signature over the raw body, and a fresh timestamp.
 */
export class AlexaVerificationError extends Error {}

export function validCertUrl(raw: string | null): boolean {
  if (!raw) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol.toLowerCase() !== "https:" || u.hostname.toLowerCase() !== "s3.amazonaws.com") return false;
  if (u.port && u.port !== "443") return false;
  // URL normalises "/echo.api/../" away; the result must still start with /echo.api/ (case-sensitive).
  return u.pathname.startsWith("/echo.api/");
}

const certCache = new Map<string, { pem: string; at: number }>();

function splitPem(pem: string): string[] {
  return pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
}

export interface VerifyDeps {
  fetcher?: typeof fetch;
  roots?: readonly string[]; // PEM roots; defaults to Node's bundled Mozilla store
  now?: () => Date;
  toleranceMs?: number;
}

export async function verifyAlexaRequest(rawBody: string, headers: { certUrl: string | null; signature256: string | null }, deps: VerifyDeps = {}) {
  const now = (deps.now ?? (() => new Date()))();
  if (!validCertUrl(headers.certUrl)) throw new AlexaVerificationError("bad certificate URL");
  if (!headers.signature256) throw new AlexaVerificationError("missing signature");
  let pem = certCache.get(headers.certUrl!)?.pem;
  if (!pem) {
    const r = await (deps.fetcher ?? fetch)(headers.certUrl!);
    if (!r.ok) throw new AlexaVerificationError("certificate download failed");
    pem = await r.text();
    certCache.set(headers.certUrl!, { pem, at: now.getTime() });
  }
  const chain = splitPem(pem).map((p) => new X509Certificate(p));
  if (!chain.length) throw new AlexaVerificationError("no certificate");
  const leaf = chain[0]!;
  for (const c of chain) {
    if (new Date(c.validFrom) > now || new Date(c.validTo) < now) throw new AlexaVerificationError("certificate not currently valid");
  }
  if (!(leaf.subjectAltName ?? "").split(/,\s*/).includes("DNS:echo-api.amazon.com")) throw new AlexaVerificationError("certificate is not for echo-api.amazon.com");
  for (let i = 0; i < chain.length - 1; i++) {
    if (!chain[i]!.verify(chain[i + 1]!.publicKey)) throw new AlexaVerificationError("broken certificate chain");
  }
  const last = chain.at(-1)!;
  const roots = (deps.roots ?? rootCertificates).map((r) => new X509Certificate(r));
  const anchored = roots.some((root) => (root.fingerprint256 === last.fingerprint256) || (last.issuer === root.subject && last.verify(root.publicKey)));
  if (!anchored) throw new AlexaVerificationError("certificate chain doesn't reach a trusted root");
  const ok = cryptoVerify("sha256", Buffer.from(rawBody, "utf8"), leaf.publicKey, Buffer.from(headers.signature256, "base64"));
  if (!ok) throw new AlexaVerificationError("signature doesn't match");
  let ts: string | undefined;
  try { ts = (JSON.parse(rawBody) as { request?: { timestamp?: string } }).request?.timestamp; } catch { throw new AlexaVerificationError("body isn't JSON"); }
  if (!ts || Math.abs(now.getTime() - Date.parse(ts)) > (deps.toleranceMs ?? 150_000)) throw new AlexaVerificationError("request is too old");
}
