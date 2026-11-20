/**
 * Bootstrap the FIRST owner (or recover owner access). System task using the
 * service role; run by the operator from a trusted machine.
 *
 *   pnpm staff:bootstrap --email owner@yourdomain.com --name "Full Name"
 *   [--can-review --qualification "Verified basis, e.g. NMLS #... verified 2026-11-20"]
 *
 * Prints a single-use link to set a password; the owner then enrolls TOTP MFA.
 * All later staff are invited from the dashboard (Staff → Invite).
 */
import { serviceClient, arg, need } from "./lib/clients";

const email = arg("email")?.toLowerCase();
const name = arg("name");
const canReview = arg("can-review") === "true";
const qualification = arg("qualification");
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
  console.error('Usage: pnpm staff:bootstrap --email owner@example.com --name "Full Name" [--can-review --qualification "..."]');
  process.exit(1);
}
if (canReview && !qualification) {
  console.error("--can-review requires --qualification describing the verified basis for review authority.");
  process.exit(1);
}

const db = serviceClient();
const site = need("NEXT_PUBLIC_SITE_URL");

let { data, error } = await db.auth.admin.generateLink({ type: "invite", email });
let type: "invite" | "recovery" = "invite";
if (error?.code === "email_exists" || error?.status === 422) {
  ({ data, error } = await db.auth.admin.generateLink({ type: "recovery", email }));
  type = "recovery";
}
if (error || !data?.user || !data.properties?.hashed_token) {
  console.error("Could not create the account link:", error?.message ?? "unknown error");
  process.exit(1);
}

const { error: upsertError } = await db.from("staff_members").upsert({
  user_id: data.user.id,
  email,
  display_name: name,
  role: "owner",
  can_publish: true,
  can_review: canReview,
  review_qualification: canReview ? qualification! : null,
  review_qualification_verified_at: canReview ? new Date().toISOString() : null,
  active: true,
  revoked_at: null,
  revoked_by: null,
});
if (upsertError) {
  console.error("Could not record staff membership:", upsertError.message);
  process.exit(1);
}
// Re-enable a previously banned account (revoked owner being restored).
await db.auth.admin.updateUserById(data.user.id, { ban_duration: "none" });
await db.from("audit_events").insert({ actor_kind: "system", action: "staff.bootstrap_owner", target_type: "staff_member", target_id: data.user.id, details: { can_review: canReview } });

console.log(`\nOwner ${type === "invite" ? "created" : "restored"}: ${email}`);
console.log("Open this single-use link (expires per your Auth settings) to set a password, then enroll an authenticator:\n");
console.log(`${site}/admin/auth/confirm?type=${type}&token_hash=${encodeURIComponent(data.properties.hashed_token)}\n`);
