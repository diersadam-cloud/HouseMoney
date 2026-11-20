import "server-only";
import { businessConfig } from "@/config/business";

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function footer() {
  const { config } = businessConfig();
  const name = config.legalName ?? "House Money";
  const addr = config.mailingAddress ?? "[Mailing address not yet configured]";
  return { text: `${name}\n${addr}`, html: `<p style="color:#5b6573;font-size:12px">${escape(name)}<br>${escape(addr)}</p>` };
}

function layout(title: string, bodyHtml: string) {
  const f = footer();
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#F8F5EF;color:#1b2430;padding:24px">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="font-weight:bold;color:#142638;font-size:18px;margin:0 0 16px">House Money</p>
<h1 style="font-size:20px;color:#142638">${escape(title)}</h1>${bodyHtml}${f.html}</div></body></html>`;
}

function oneClickUrl(pageUrl: string) {
  const u = new URL(pageUrl);
  u.pathname = "/api/newsletter/unsubscribe";
  return u.toString();
}

export function newsletterConfirmationEmail(p: { confirmUrl: string; unsubscribeUrl: string }) {
  const subject = "Confirm your House Money newsletter subscription";
  const f = footer();
  const text = `Please confirm your subscription to the House Money newsletter:\n${p.confirmUrl}\n\nThis link expires in 48 hours. If you didn't request this, ignore this email and you won't be subscribed.\n\nUnsubscribe at any time: ${p.unsubscribeUrl}\n\n${f.text}`;
  const html = layout(
    "Confirm your subscription",
    `<p>Tap the button to confirm you want the House Money newsletter.</p>
<p><a href="${escape(p.confirmUrl)}" style="display:inline-block;background:#087F8C;color:#ffffff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Confirm subscription</a></p>
<p>This link expires in 48 hours. If you didn't ask for this, ignore this email — you won't be subscribed.</p>
<p style="font-size:13px"><a href="${escape(p.unsubscribeUrl)}" style="color:#087F8C">Unsubscribe</a></p>`,
  );
  return {
    subject,
    text,
    html,
    headers: {
      "List-Unsubscribe": `<${oneClickUrl(p.unsubscribeUrl)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export function staffInviteEmail(p: { actionUrl: string; kind: "invite" | "recovery" }) {
  const subject = p.kind === "invite" ? "Your House Money staff invitation" : "Reset your House Money staff password";
  const intro =
    p.kind === "invite"
      ? "You've been invited to the House Money staff dashboard. Use this one-time link to set your password, then enroll an authenticator app."
      : "A password reset was requested for your House Money staff account. Use this one-time link to choose a new password.";
  const text = `${intro}\n\n${p.actionUrl}\n\nThe link expires soon and works once. If you weren't expecting this, ignore it and tell the site owner.`;
  const html = layout(
    subject,
    `<p>${escape(intro)}</p><p><a href="${escape(p.actionUrl)}" style="display:inline-block;background:#142638;color:#ffffff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${p.kind === "invite" ? "Accept invitation" : "Reset password"}</a></p><p>The link expires soon and works once. If you weren't expecting this, ignore it and tell the site owner.</p>`,
  );
  return { subject, text, html, headers: {} };
}

export function inquiryNotificationEmail(p: { dashboardUrl: string }) {
  const subject = "New advertiser inquiry";
  const text = `A new advertiser inquiry was received. Details are available to authorized staff in the dashboard:\n${p.dashboardUrl}`;
  const html = layout(subject, `<p>A new advertiser inquiry was received. Details are available to authorized staff in the dashboard.</p><p><a href="${escape(p.dashboardUrl)}">Open inquiries</a></p>`);
  return { subject, text, html, headers: {} };
}
