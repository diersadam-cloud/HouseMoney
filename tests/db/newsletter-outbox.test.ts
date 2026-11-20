import { afterAll, describe, expect, it } from "vitest";
import { pool, service, sha, token, uniq } from "./helpers";

const svc = service();
afterAll(() => pool.end());

async function request(email: string) {
  const c = token();
  const u = token();
  const { data, error } = await svc.rpc("system_newsletter_request", {
    p_email: email, p_consent_version: "test-v1", p_consent_text: "Test consent text", p_source: "home",
    p_confirm_token_hash: sha(c), p_unsubscribe_token_hash: sha(u),
    p_confirm_url: `http://x/newsletter/confirm?token=${c}`, p_unsubscribe_url: `http://x/unsubscribe?token=${u}`,
  });
  if (error) throw error;
  return { outcome: data, confirm: c, unsub: u };
}
const sub = async (email: string) => (await pool.query("select * from public.newsletter_subscribers where email = $1", [email])).rows[0];
const jobs = async (email: string) => (await pool.query("select * from public.email_outbox where to_email = $1 order by created_at", [email])).rows;

describe("double opt-in newsletter", () => {
  it("stores pending status + consent evidence and queues exactly one confirmation", async () => {
    const email = `nl-${uniq()}@test.example`;
    expect((await request(email)).outcome).toBe("queued");
    const s = await sub(email);
    expect(s.status).toBe("pending");
    expect(s.consent_version).toBe("test-v1");
    const ev = (await pool.query("select event, consent_text, source from public.consent_events where subscriber_id = $1", [s.id])).rows;
    expect(ev).toEqual([{ event: "subscribe_requested", consent_text: "Test consent text", source: "home" }]);
    expect(await jobs(email)).toHaveLength(1);
    // Duplicate request within 10 minutes: no second email, no reset.
    expect((await request(email)).outcome).toBe("recently_sent");
    expect(await jobs(email)).toHaveLength(1);
    // Tokens are stored only as hashes.
    const t = (await pool.query("select token_hash from public.subscription_tokens where subscriber_id = $1", [s.id])).rows;
    expect(t.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
  });

  it("activates only with a valid, unexpired, single-use token", async () => {
    const email = `nl-${uniq()}@test.example`;
    const { confirm } = await request(email);
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha("wrong") })).data).toBe("invalid");
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha(confirm) })).data).toBe("confirmed");
    expect((await sub(email)).status).toBe("active");
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha(confirm) })).data).toBe("already_confirmed");
    expect((await request(email)).outcome).toBe("already_active");
  });

  it("rejects expired confirmation links", async () => {
    const email = `nl-${uniq()}@test.example`;
    const { confirm } = await request(email);
    await pool.query("update public.subscription_tokens set expires_at = now() - interval '1 minute' where token_hash = $1", [sha(confirm)]);
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha(confirm) })).data).toBe("expired");
    expect((await sub(email)).status).toBe("pending");
  });

  it("unsubscribe is immediate, suppresses, cancels queued jobs, and a delayed confirmation can't reverse it", async () => {
    const email = `nl-${uniq()}@test.example`;
    const { confirm, unsub } = await request(email);
    expect((await svc.rpc("system_newsletter_unsubscribe_token", { p_token_hash: sha(unsub) })).data).toBe("unsubscribed");
    expect((await sub(email)).status).toBe("unsubscribed");
    expect((await jobs(email))[0].status).toBe("cancelled");
    expect((await jobs(email))[0].payload).toEqual({});
    const supp = (await pool.query("select reason from public.suppression_records where email_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [email])).rows;
    expect(supp).toEqual([{ reason: "unsubscribed" }]);
    // The old confirmation link (e.g. opened late) must not resubscribe.
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha(confirm) })).data).toBe("invalid");
    expect((await sub(email)).status).toBe("unsubscribed");
    expect((await svc.rpc("system_newsletter_unsubscribe_token", { p_token_hash: sha(unsub) })).data).toBe("already_unsubscribed");
  });

  it("re-subscription after unsubscribe requires a fresh double opt-in and lifts only the unsubscribe suppression", async () => {
    const email = `nl-${uniq()}@test.example`;
    await svc.rpc("system_newsletter_unsubscribe_email", { p_email: email }); // suppress before ever subscribing
    const r = await request(email);
    expect(r.outcome).toBe("queued");
    expect((await sub(email)).status).toBe("pending");
    expect((await svc.rpc("system_newsletter_confirm", { p_token_hash: sha(r.confirm) })).data).toBe("confirmed");
    const supp = (await pool.query("select 1 from public.suppression_records where email_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [email])).rows;
    expect(supp).toHaveLength(0);
  });

  it("complaint/bounce suppression blocks new requests entirely", async () => {
    const email = `nl-${uniq()}@test.example`;
    await pool.query("insert into public.suppression_records (email_hash, reason) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'complaint')", [email]);
    expect((await request(email)).outcome).toBe("suppressed");
    expect(await jobs(email)).toHaveLength(0);
  });

  it("unsubscribe-by-email for an unknown address still suppresses without revealing anything", async () => {
    const email = `nobody-${uniq()}@test.example`;
    const { data, error } = await svc.rpc("system_newsletter_unsubscribe_email", { p_email: email });
    expect(error).toBeNull();
    expect(data).toBeNull();
    expect(await sub(email)).toBeUndefined();
  });
});

describe("durable outbox", () => {
  it("claims with SKIP LOCKED, retries with backoff, then fails visibly after max attempts", async () => {
    const email = `ob-${uniq()}@test.example`;
    await request(email);
    const [job] = await jobs(email);
    await pool.query("update public.email_outbox set next_attempt_at = now() - interval '1 day', max_attempts = 2 where id = $1", [job.id]);
    // Claim only our job by fencing others into the future for this check.
    const claim = async () => {
      const { data } = await svc.rpc("system_outbox_claim", { p_worker: "test", p_limit: 50 });
      const mine = (data ?? []).find((j) => j.id === job.id);
      // Release anything else we grabbed.
      for (const other of (data ?? []).filter((j) => j.id !== job.id)) await pool.query("update public.email_outbox set status='pending', locked_at=null, attempts=attempts-1 where id=$1", [other.id]);
      return mine;
    };
    expect((await claim())?.attempts).toBe(1);
    expect((await svc.rpc("system_outbox_precheck", { p_id: job.id })).data).toBe("ok");
    expect((await svc.rpc("system_outbox_mark_failed", { p_id: job.id, p_error: "provider timeout", p_retryable: true })).data).toBe("retry_scheduled");
    let row = (await jobs(email))[0];
    expect(row.status).toBe("pending");
    expect(new Date(row.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    await pool.query("update public.email_outbox set next_attempt_at = now() - interval '1 second' where id = $1", [job.id]);
    expect((await claim())?.attempts).toBe(2);
    expect((await svc.rpc("system_outbox_mark_failed", { p_id: job.id, p_error: "provider timeout", p_retryable: true })).data).toBe("failed");
    row = (await jobs(email))[0];
    expect(row.status).toBe("failed");
    expect(row.last_error).toBe("provider timeout");
  });

  it("precheck cancels a job whose subscriber unsubscribed after it was claimed", async () => {
    const email = `ob-${uniq()}@test.example`;
    const { unsub } = await request(email);
    const [job] = await jobs(email);
    await pool.query("update public.email_outbox set status = 'processing', locked_at = now(), attempts = 1 where id = $1", [job.id]);
    await svc.rpc("system_newsletter_unsubscribe_token", { p_token_hash: sha(unsub) });
    // unsubscribe cancels pending/failed jobs; a job already in flight is caught by precheck:
    expect((await svc.rpc("system_outbox_precheck", { p_id: job.id })).data).toBe("subscriber_not_pending");
    expect((await jobs(email))[0].status).toBe("cancelled");
  });

  it("mark_sent scrubs one-time links from the payload and is idempotent", async () => {
    const email = `ob-${uniq()}@test.example`;
    await request(email);
    const [job] = await jobs(email);
    await pool.query("update public.email_outbox set status = 'processing', locked_at = now(), attempts = 1 where id = $1", [job.id]);
    await svc.rpc("system_outbox_mark_sent", { p_id: job.id, p_provider: "test", p_message_id: "m1" });
    await svc.rpc("system_outbox_mark_sent", { p_id: job.id, p_provider: "test", p_message_id: "m2" });
    const row = (await jobs(email))[0];
    expect(row.status).toBe("sent");
    expect(row.payload).toEqual({});
    expect(row.provider_message_id).toBe("m1");
  });
});

describe("rate limiting", () => {
  it("is enforced in the database across callers", async () => {
    const bucket = `test:${uniq()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await svc.rpc("system_rate_limit", { p_bucket: bucket, p_limit: 3, p_window_seconds: 60 })).data);
    expect(results).toEqual([true, true, true, false]);
  });
});
