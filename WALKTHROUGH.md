# Walkthrough

## Public site

1. **Homepage (`/`)** — headline "Buying a home is complicated. Understanding it shouldn't be." A working quick budget check (income, debts, down payment) shows an *Illustrative budget estimate*; **Find your homebuying budget** carries those three numbers (browser-only) into the full calculator. Below: three tools, the five-step first-time buyer path, episodes (or "Episodes are coming" when none are published), featured guides (or an "in editorial review" state), editorial standards, newsletter signup, and at most one labeled sponsor unit.
2. **Start here (`/start-here`)** — five ordered steps; each links a guide when published ("Guide in editorial review" otherwise) and a calculator.
3. **Tools (`/tools`)**
   - **Mortgage payment** — price, synchronized down payment $/%, rate (labeled note rate, not APR), term, taxes ($ or % mode), insurance, HOA, mortgage insurance (none / your quote / illustrative with stated basis), separate maintenance allowance. Results itemize each component, a balance/interest chart with a yearly table, total interest, and the rounding-adjusted final payment.
   - **Affordability** — ratio ceiling (lower of housing and total-debt limits, with the math shown), solved price with breakdown, optional comfortable-budget comparison including maintenance, and a ratio sensitivity table. Infeasible and above-range cases show explanations, not numbers.
   - **Cash to close** — itemized fees, points (% of loan principal), prepaids, escrow, credits, earnest money; review flags for excess credits, negative cash, and likely double counting; reserves/moving shown separately.
   - Every tool: **Print or save as PDF** produces a report with inputs, results, assumptions, engine version, and limitations. On phones, a sticky bar shows the key result.
4. **Guides (`/learn`)** — Postgres full-text search over published guides and transcripts, topic chips, empty and error states. Article pages show author, review record (only when real), sources, corrections, related tool, table of contents, newsletter signup, sponsor unit after the body.
5. **Videos (`/videos`, `/videos/[slug]`)** — local placeholder until **Play** (then youtube-nocookie embed), chapters that seek the player, full transcript, sponsorship disclosure, related tool and guides.
6. **About, Editorial policy, Advertise, Privacy, Terms, Disclosures** — legal pages carry a "Review draft — not yet approved" banner until `LEGAL_NOTICES_APPROVED=true`. Advertise explains what can and can't be bought and has the inquiry form.
7. **Newsletter** — checkbox with exact consent text → neutral "check your inbox" → email with confirm and unsubscribe links → confirm page requires a click (scanner-safe) → `/unsubscribe` works by link or by typing an address.

## Staff dashboard (`/admin`)

1. **Sign in** → **two-step verification** (enroll TOTP via QR on first sign-in). Nothing else is reachable before MFA.
2. **Dashboard** — counts that need attention: drafts, awaiting review, approved-not-published, review due within 30 days, pending calculator defaults, new inquiries, failed emails.
3. **Guides & videos** — create a guide or episode (YouTube ID/URL validated; chapters as `m:ss Title` lines; transcript; sponsorship disclosure; sources as `Title | Publisher | https://… | date`). Every save is a new revision; the live page is untouched. The workflow panel shows Submit → Review (approve with next-review date, or request changes; authors can't review their own work) → Publish (exact revision) → Unpublish (reason required). Revision history shows each decision; **Preview** is private and uncached. Corrections add a dated public note.
4. **Review queue** — submitted items and published items due for review.
5. **Calculator defaults** — immutable snapshots; propose a new version (JSON validated against the schema); a different reviewer approves.
6. **Advertiser inquiries** — read, set status, keep internal notes.
7. **Sponsorships** — add sponsors (unverified until an owner records how identity was verified), create fixed-fee campaigns with pricing basis and deliverables, upload private pricing-support/agreement files (PDF/images, content-checked), create immutable creative versions (label "Sponsored by X" or "Advertisement", https destination, optional image with alt text), approve/reject, schedule placements per slot, suspend instantly, apply legal holds, see rendered/click counts (with definitions), export the campaign record as CSV.
8. **Subscribers** (owner) — counts, recent records with consent version, audited CSV export including suppression state, manual suppression.
9. **Email outbox** (owner) — job status, attempts, errors, retry for failed jobs; banner when email isn't configured.
10. **Reports** — aggregate counts for 7/30/90/365 days with metric definitions and limitations.
11. **Staff** — invite (single-use link by email), edit role and capabilities (review requires a verified qualification), revoke/restore, reset a lost authenticator.
12. **Audit history** (owner) — append-only event list.
13. **Settings & launch** (owner) — automated launch checklist and the YouTube campaign-id allowlist.
