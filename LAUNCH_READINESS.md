# Launch readiness

**Status: not ready for public launch.** The software is a reviewable, tested build. Public launch is blocked by missing business facts, unreviewed legal notices, unverified sources in the starter guides, and external setup. Nothing here is a legal opinion, compliance certification, or independent security audit.

## Launch blockers

| # | Blocker | Owner action |
| --- | --- | --- |
| 1 | **Business identity not configured**: legal name, contact email, mailing address, domain, YouTube channel URL, social links, verified team bios | Provide values; set `BUSINESS_*`, `YOUTUBE_CHANNEL_URL`, `SOCIAL_LINKS_JSON`, `TEAM_JSON` |
| 2 | **Legal notices are review drafts** (privacy, terms, disclosures) with placeholders for governing law, liability, final processor list | Counsel review against the actual implementation; then `LEGAL_NOTICES_APPROVED=true` + effective date |
| 3 | **No qualified reviewer** exists. Review authority requires a verified credential | Recruit/identify a reviewer; owner records the verified qualification in Staff |
| 4 | **Starter guides are unpublished drafts with unverified citations.** This build environment could not reach consumerfinance.gov, ecfr.gov, or law.cornell.edu, so every source URL and regulatory claim is listed as an "Open review item" in each draft | Reviewer verifies each URL/claim, edits, approves |
| 5 | **Calculator defaults snapshot is pending review** (bundled illustrative values are labeled as such) | Reviewer approves `v2026.11-illustrative` or a revised version |
| 6 | **Email sending not configured** (no verified domain, sender, or API key); CAN-SPAM requires a valid physical postal address in commercial email | Verify domain in Resend; set `EMAIL_*`; add mailing address |
| 7 | **Production infrastructure not provisioned**: Supabase project, Vercel project, every-minute worker schedule (Vercel Pro or alternative), uptime monitor, bucket backups | See OPERATIONS.md "First deployment" |
| 8 | **No real videos or sponsor materials** | Supply episodes (ID, transcript, chapters, disclosures) and, for any campaign, verified sponsor identity, agreement, pricing support, and approved creative |
| 9 | Production backup **restore not tested** | Run the restore procedure into a separate project and record the result |

## Review list for the owner and qualified counsel

### Advertising and sponsorships
- RESPA §8 / Regulation X §1024.14: confirm that fixed-fee advertising for documented media services, with no payment tied to referrals, inquiries, applications, approvals, loan size, or closings, is structured appropriately; review the actual agreements and pricing support (fair market value for services actually performed).
- Regulation Z §1026.24 (and state law) for any creative that advertises credit terms: trigger terms, required disclosures, APR presentation. Build a reviewed template before approving such creative.
- Regulation N (12 CFR 1014) recordkeeping: the app retains creative versions, disclosures, approvals, supporting documents, and dissemination dates for ≥ 24 months after last dissemination with legal holds — confirm the retention period and which campaigns are "covered."
- FTC endorsement/sponsorship guidance for video sponsorship disclosures (in-video wording and placement, presenter's statements).
- Whether the presenter's statements or any House Money content could be treated as advertising for a specific lender.

### State activity and licensing
- Confirm that publishing education + selling fixed-fee advertising does not constitute mortgage brokering, lead generation, or loan origination activity requiring licensure in any state where the site is available. (The product intentionally excludes lead sales, lender matching, handoffs, and applications.)

### Privacy
- Privacy notice accuracy versus DATA_PRIVACY.md; state privacy laws' applicability thresholds; Global Privacy Control handling; children's data statement.
- CAN-SPAM requirements for the newsletter (sender identity, postal address, working unsubscribe honored promptly — implemented as immediate).
- Data-processing agreements with Supabase, Vercel, Resend; data location.
- GLBA / FTC Safeguards Rule applicability: the site collects no consumer financial information server-side, but counsel should confirm whether the operator is a "financial institution" for any purpose.
- Breach-notification obligations and incident contacts.

### Terms
- Governing law, dispute resolution, limitation of liability, and educational disclaimers.

## What is ready (evidence in TEST_REPORT.md)

Public site and calculators; editorial workflow with exact-revision approval and atomic publication; staff invite-only access with TOTP MFA and revocation; newsletter double opt-in with suppression; inquiry handling; sponsorship management with disclosure labels and retention; aggregate measurement; security headers/CSP; automated tests at unit, database-policy, and browser levels; deployment configuration.

## Smallest next action

Send the operator details listed in blocker #1 (legal name, contact email, mailing address, domain, YouTube channel URL) and name the person who will serve as qualified reviewer — those unblock legal review, email setup, and the first publication.
