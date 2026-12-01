# HostNova v5.21 — duplicate login OTP fix & domain checkout prerequisites

## Admin/customer OTP
- A successful email or username + password login generates a pending session.
- A new 6-digit OTP is emailed for each independent login.
- If a form submits twice or the browser retries during the same 60-second period while the first login remains pending, the fresh OTP is reused (only one email).
- Account-scoped DB advisory locks serialize sends even with more than one Render worker.
- Resend is available after 60 seconds, and expires in 10 minutes.
- The server's session remains unverified until OTP confirmation; entering the code grants access.

## Safe deployment
Extract this package and upload its contents (not the outer folder) to GitHub. Preserve existing Render variables, cPanel wallet settings and Neon database. The application performs an idempotent migration to add `digest_scope` to `session_reauth_codes`. Commit and deploy the latest revision.
Do not expose your `.env` or admin/API credentials.

## Domains remain paused until you enable them
Your screenshot has 3 distinct amber flags: `Domain Checkout Admin Enabled`, `Explicit Domain Selling Flags`, and `Domain Registration Flag`. They are not fixed by OTP changes. First verify a live Dynadot exact quote and prepaid credit, and NOWPayments settlement/webhook. Next, in Admin Centre → Domains, choose accepted payment coins, tick **Accept new domain payments** and Save. Only after a controlled live test, set `ENABLE_DOMAIN_LIVE_REGISTRATION=true` to permit actual charged Dynadot registration. Keep it false until you're ready.

## Provider balance unavailable
Zero USD should appear as $0.00, not unavailable. An unavailable Dynadot balance indicates a failed/unsupported API request or unexpected response. Check Dynadot credentials, account mode, API IP allowlist and the provider's own dashboard. NOWPayments custody balance is not always offered/enabled and is not required for domain checkout. Provider readiness badges only check whether credentials are present.

## Test
1. Sign out from HostNova Admin.
2. In a private Chrome window, enter administrator email/password once. Only one code email should arrive.
3. Enter that code and confirm admin access.
4. Sign out and log in again; one NEW OTP must be sent.
5. While signed in, active usage should not trigger any extra email OTP.
6. Check that successful domain checkout and live registrar activation are still deliberately gated until real provider tests.
