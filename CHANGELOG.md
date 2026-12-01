# HostNova updates

## v5.47 — Neon Saver
- Lower idle Neon PostgreSQL polling using one consolidated 30-minute backup job.
- Immediate webhook handling, domain reconciliation on startup and explicit payment checks remain intact.
- Outbound emails flush when queued and in small sequential batches; empty-queue checks no longer run every 8 seconds.
- Frontend session and order-refresh polls slowed, and hidden cPanel tab checks suppressed.
- Existing v5.46 Message Centre broadcast fixes and v5.45 registrar safety features preserved.

## v5.46.0 — 2026-11-11
- Fix Message Centre all-customers email queue handling with Node-generated IDs, typed bulk insert, and in-app broadcast fallback if email queue fails.
- Default mass email opt-in OFF and clarify that marketing mail requires customer consent and unsubscribe capability.
- Add safe queue-specific diagnostic reference and durable warning when in-app succeeds but email queuing fails.
- Keep OxaPay, Dynadot registrar safeguards, and cPanel lifetime payments from v5.45 intact.

# HostNova v5.45.0 — Payment-before-registration safety and customer notifications (2026-11-11)

- Built on v5.44.3, retaining OxaPay, Message Centre diagnostics, and cPanel lifetime payments.
- Paid Dynadot HTTP 400 rejection now pauses **new** domain invoices, keeps old payments and registration reconciliation intact, and alerts the administrator.
- Read-only exact quote distinguishes available domains from HostNova purchase readiness, including Dynadot credit and safety-pause controls.
- Stronger registrar contact preflight (including full-name formatting) occurs before crypto invoice creation.
- Detailed registrar 400 errors safely classified without exposing user data; admin can inspect a rejection code.
- Idempotent customer in-app messages and queued emails for verified payment, registration confirmation, and paid registration failure, including historical paid/needs_review backfill.
- Checkout requires explicit acknowledgment of resolved registrar problems before reopening new invoices.
- 256 local automated tests; real payment and registrar fulfilment must still be tested.

# HostNova v5.44.3 — Message Centre error diagnosis and send confirmation

- Fixes a misleading UI problem where a message saved successfully to the customer inbox could be reported as failed if the subsequent message-history refresh failed. Send confirmation now reflects the actual POST result, and history-refresh errors are reported separately.
- Adds a short, non-sensitive error reference (`HN-XXXXXXXX`) to unexpected server errors. HostNova logs that reference and the failure category in Render, without recording message text, passwords, API keys or customer email addresses.
- Adds a specific warning when a Message Centre failure is related to missing database objects/permissions. Remains strict about not reporting an email as sent if it was not queued.
- Maintains v5.44.2 OxaPay domain checkout, Dynadot registration workflow, cart and cPanel all-time accepted amount.

**Important:** This update improves error visibility and fixes the false-negative send report, but the specific live failing SQL operation cannot be diagnosed without inspecting the corresponding Render error. If a failed `POST` persists, open Render > Logs and search for the new `HN-...` error reference. Do not share secrets or customer message contents. For isolation, first send a direct in-app message with **Also email** unticked; then test with email enabled.

## v5.44.2 — Customer-friendly domain checkout and payment instructions (6 November 2026)
- Removes the long customer-facing disclaimer about prepaid registrar credit and payment gateway internals from domain checkout.
- Presents a short, neutral three-step purchase guide: review details, pay through secure invoice, track domain registration.
- Updates OxaPay and legacy invoice dialogs to show actionable directions without exposing merchant settlement or funded Dynadot details.
- Domain invoice creation failures now show a calm, inline checkout message instead of an alarming red toast. The failure is still reported, and no invoice is falsely presented as paid.
- Preserves the distinction between payment confirmation and actual domain registration. The domain is Active only after the registrar confirms registration.
- Keeps the OxaPay domain checkout integration, previous NOWPayments invoice reconciliation, manual cPanel payments, and lifetime accepted cPanel revenue total.
- No new Render secrets, database migrations, or gateway configuration changes required.

## v5.44 — OxaPay domain checkout, preserved legacy invoices + cPanel lifetime totals (6 November 2026)
- New domain purchases use OxaPay hosted USD invoices when DOMAIN_PAYMENT_PROVIDER=oxapay and OXAPAY_MERCHANT_API_KEY is configured.
- OxaPay signed webhook and independently verified GET payment information; strict original-order reference and USD amount matching.
- New OxaPay payment tracking URL and ID saved in Neon with a payment_provider field; existing records default to nowpayments.
- A completed invoice is not domain registration; prepaid Dynadot one-shot registration and independent ownership confirmation remain required.
- Legacy NOWPayments customer domain invoices and wallet/hosting payments are preserved and continue to reconcile if the original NOWPayments credentials remain in Render.
- Cart shows an OxaPay hosted Continue Payment flow and retains the unpaid invoice in cart history until status changes or expiry.
- Carries forward the v5.42.1 cPanel admin All-Time Payments Accepted lifetime totals.
- Payment provider failures remain safe: rejected invoices leave a non-blocking failed record; uncertain HTTP results go to owner review, not automatic retries.

## v5.42.1 — All-time confirmed cPanel payment totals (2026-11-03)

- Admin Centre → cPanel & payments now shows **All-time cPanel payments accepted** in USD and the lifetime count of **confirmed payments**.
- Database aggregation covers **all** cPanel order records, not just the latest 150 entries displayed in the queue.
- Only paid direct-wallet cPanel orders with a confirmed `paid_at` date and `invoice_state='paid'` are counted. Pending, unverified payment claims, and unpaid invoices are excluded.
- Shows the true count of all-time orders separately from the most recent 150 order cards.
- Displayed figure is gross verified USD invoiced revenue, before fees/refunds. It is not the current wallet balance or profit.
- No database migration, new secret or cPanel payment-flow changes required.
- Source baseline: **v5.42.0**. Do not overwrite a later deployed build with these older full files; merge changes or supply the newer source first.

## v5.42.0 — Recovery of unconfirmed NOWPayments payment creation (2026-10-30)

- Fixed operator confusion: a HostNova internal order with `creation_uncertain`, no NOWPayments payment ID, and no deposit address is a checkout attempt, NOT a payable invoice or confirmed payment.
- An owner-only, audited **Review missing NOWPayments invoice** action for attempts older than 30 minutes. The owner must first independently check merchant records, type the exact HND reference, describe evidence, and confirm no matching provider payment. Unknown or paid orders remain protected.
- This action releases the blocking HostNova reservation while preserving the original order and creating an audit row. There is no destructive Neon deletion, no automatic payment settlement, and no Dynadot registration attempt.
- A later valid signed NOWPayments callback associated with an administratively released attempt is flagged for manual review rather than automatically registered.
- New ambiguous creation failures store a safe diagnostic reason without leaking private provider data.
- Existing v5.41 expired-invoice recovery, v5.40 cart options and v5.39 checkout handling are retained.

## v5.41.0 — Safe recovery from duplicate domain invoice holds (2026-10-30)

- On checkout, old unpaid 30-minute reservations are rechecked against NOWPayments before the domain can be quoted for payment again; an already-started or ambiguous transfer cannot be released.
- Admin Centre → Domains has a safe recheck action for expired unpaid checkout records from other customer accounts, without deleting historical receipts.
- Separate late-payment review status avoids duplicate unique-order collisions; late funds never auto-register a stale quote.
- Clarifies that "outstanding checkout" is a HostNova order-state conflict, **not** proof that a $3 NOWPayments payment is too small.
- Existing v5.40 cart menu, cancellation, payment reconciliation, Dynadot prepaid registration, and records are preserved.

## v5.39.0 — cart cleanup, visible remove/cancel menus, live-price refresh, NOWPayments minimum-price diagnostics

- Fixed misleading `$0.00 + quotes` cart preview after sign-in by reloading exact live Dynadot quotes and showing quote-pending state instead of zero.
- Added three-dot cart actions to remove a domain or hosting selection or safely cancel eligible unpaid invoices (cPanel and domain).
- Kept saved payable invoices in Neon across logouts, while removing stale/paid/registered domain selections from the active cart after server confirmation.
- Added NOWPayments fixed-rate minimum-amount preflight for the selected pay coin and actual payout coin (BTC by default). Prevents attempting a tiny invoice the provider will reject.
- Provider's definitive invoice rejections now release a domain checkout hold and display a safe, actionable message. Network/ambiguous attempts remain locked for support review rather than risking duplicate charges.
- Reuses the same customer's valid unpaid domain invoice for repeat checkout submissions. Polls order statuses only while customer views relevant pages.
- Kept 30-minute HostNova invoice deadlines and 24-hour abandoned-cart retention. Invoices are never erased from financial audit history.

## v5.38.0 — Verified Google place suggestions, ISO countries and persistent timed domain invoices

Adds country dropdowns to registration and domain purchases, optional Google Places address selection checked server-side, expanded owner customer account details, 30-minute domain payment deadlines, saved invoices accessible after logout, cancellation of unpaid invoices, and 24-hour abandoned cart pruning without deleting financial history. See HOSTNOVA-V5.38-ADDRESS-AND-DOMAIN-INVOICE-LIFECYCLE.md.

## v5.37 — Admin timestamps and activity timeline (2026-10-27)
- Shows exact received/created dates and times for customer support tickets, individual ticket replies, cPanel orders, verified payments, activations, domain enquiries and invoices, domain registrations, messages and customer activity.
- Adds a read-only, admin-authenticated recent-activity timeline with manual refresh and a visible-tab 90-second refresh.
- Displays Africa/Lagos (WAT) consistently without modifying existing UTC database values or event history.
- Adds a local-time clock and retains existing cPanel compact Manage panels and other functionality.
- Includes automated timezone and route protections tests; no new environment secrets or database migration.

## v5.36 — Customer registration link fix
- Fixed a real navigation conflict: `/admin#/register` was silently forced back to admin login, making Register appear unresponsive.
- Registration calls-to-action and both login-page links now navigate to the public `/#/register` URL; legacy admin URLs redirect to it.
- Kept the admin-only account model, public three-step registration, email OTP and payment/hosting integrations unchanged.
- Added regression tests for login screens and sign-up links; refreshed versioned frontend assets.

# v5.35 — Customer Registration & Checkout Admin-Switch Reliability (2026-10-27)

- Atomic database transaction for registration user+session; rolls back half-created accounts on failure.
- Separate registration rate limit from normal logins; better signup validation and form-level error display.
- Clear verification-email recovery message after account creation, if OTP delivery fails.
- Domain checkout switch visibly reflects successful database save even when unrelated admin refresh fails.
- Neon-sourced domain checkout switch in admin readiness/public config/checkout, preventing multi-worker stale status.
- Safe, actionable service messages on known registration and checkout prerequisite failures.
- Preserves the one-hour rolling login session, fresh login OTP, invoices, finance, cPanel, Telegram, Dynadot, and NOWPayments.

# HostNova v5.34 — cPanel Queues & Finance Exports (2026-10-26)

- cPanel admin orders divided into **Needs activation**, **Awaiting payment**, **Activated**, and **All** with counts. Existing active orders stay compact with a **Manage** editor; unpaid and activation orders now stay compact too until **Manage** is selected.
- The cPanel queue appears above settings and wallets for faster daily administration. Payments still require independent manual blockchain verification; no passwords are displayed in the order list.
- Finance has **This Week** (Monday through now, Africa/Lagos) and **This Month** (first day through now, Africa/Lagos) USD snapshots; cPanel verified payments and registered domain sale ledger records only count as completed sales.
- Paid but unregistered domain amounts and confirmed service-credit deposits are disclosed separately, NOT counted as revenue; supplier costs are shown; company hosting costs, provider fees, taxes, refunds, and settlements are not known and must be reconciled.
- Owner-only, authenticated downloadable **CSV** and **PDF** financial activity statements for week/month/all recorded activity. Reports are internal management reports, NOT bank statements. Export contains recorded customer emails and invoice references, so protect downloaded files.
- No schema reset, no changed payment lifecycle; only two optional indexes added for finance reporting performance. All previous v5.33 functionality retained.

## v5.33.0 — Login and verification experience (2026-10-26)
- Reuse a still-pending, same-browser, same-user OTP challenge after a correctly authenticated password retry; no second OTP email/session.
- Restore OTP resend cooldown across refresh from session data; show live resend countdown.
- Serialize login and OTP submissions globally to avoid double taps and duplicated requests.
- Ignore stale async auth failures from a previous session and remove dangerous background logout races.
- Avoid redundant dashboard refresh and duplicate red error banners after authentication.
- Preserve one-hour inactivity session expiry, explicit logout, owner access control, and all v5.32 features.
- 182 automated tests passing, including six new regression tests for login glitches.

## v5.32.0 — Fix Render startup failure from early ownerOnly middleware reference (2026-10-26)
- Fixed `ReferenceError: Cannot access 'ownerOnly' before initialization` during route registration at the admin Telegram activity test endpoint.
- Define owner-only authorization middleware immediately after the existing `auth` / `admin` middlewares, before any route attempts to register it. This preserves the owner-only permissions for customer management and admin broadcast features.
- Added a runtime module-registration regression test that catches undefined or not-yet-initialized route middleware. Startup can be tested without requiring live credentials or database access.
- No changes to cPanel payment processing, domain registration, existing sessions, messaging, Telegram notifications, or customer data.

## v5.31.0 — Flexible cPanel login links (2026-10-26)
- Accept HTTP, HTTPS, `www.` and bare server/host names when delivering or editing cPanel login details; normalize bare hosts to HTTPS.
- Replace restrictive native URL inputs with URL-friendly text fields, while retaining strict server-side URL validation.
- Make HTTP login destination links function without automatic CSP HTTPS rewriting; warn customers that HTTP connections are unencrypted.
- Includes all v5.30 and earlier features, including compact Manage, customer support Telegram alerts and message/email delivery.

## v5.30.0 — Platform-wide Telegram alerts (2026-10-26)
- Reuse existing private cPanel Telegram bot credentials for new support tickets, customer replies, domain enquiries, domain invoices, verified payment status, confirmed registrations, manual-review errors, and newly verified customer registrations.
- Owner-only test button in existing Admin Centre Overview; independent optional notification category switches.
- Keep notifications best effort, protect customer secrets, and preserve DB payment-authority safeguards.
- Includes compact cPanel order Manage controls and password rotation behaviour from v5.29.

## v5.29 — Compact delivered cPanel orders (2026-10-26)
- Delivered/active cPanel services now occupy one small admin list row showing customer, service, invoice, price and status.
- Manage opens the details and editing form only for that selected active service; close collapses it again.
- Existing active services can update their cPanel URL and username without entering a new password.
- Optional password rotation issues a new encrypted, single-view temporary secret; no passwords are emailed.
- Changes to active cPanel access trigger a new in-app notice and branded email (with unique per-change queue ID). No-op saves do not notify.
- Paid orders pending activation retain their existing verification and delivery workflow.

## v5.28 — Transactional cPanel email and message centre delivery

- Queued Resend payment-confirmed and cPanel-activated notices; no temporary password in email.
- Optional direct/broadcast email copies for Message Centre, delivery status, and customer inbox refresh.
- Durable Postgres queue, deduplication and retry.

## v5.27 — Customer directory, private/broadcast message centre, one-hour rolling inactivity (2026-10-25)

- New owner-only Users tab with searchable paginated customer directory, account activity, suspend/restore, session revocation, and audit logs.
- New owner-only Message Centre for selected user or all existing customers with customer inbox, unread indicators and read receipts. In-app only; no bulk email.
- Login inactivity limit extended from 20 to 60 minutes on server and client, preserving OTP-every-login and logout-now behaviour.
- Existing cPanel invoice recovery, manual payment verification/delivery, Telegram notifications, Dynadot and NOWPayments flows are otherwise unchanged.

## v5.26.0 — Retained cPanel invoices and resume payment after sign-out
- Existing unpaid cPanel direct-wallet invoices appear in the customer cart and cart checkout after login/OTP, even following a 20-minute inactive session logout or a device refresh.
- The existing invoice reference, chosen package, approved USD total, network, and previously issued wallet/QR remain owned by the logged-in customer and loaded from PostgreSQL (not localStorage).
- Customers can reopen their saved invoice to pay or submit their genuine transaction hash; submitted proofs remain marked for manual admin review, not automatically marked paid.
- The selected hosting plan draft also survives sign-out on the same device in user-scoped localStorage, without persisting payment or credential secrets.
- Submitting the same unpaid cPanel plan/domain returns the previously saved invoice instead of generating a second one.
- Preserves the 20-minute rolling inactivity policy and fresh email OTP for every new login; no session-security bypass.
- Existing Dynadot automatic domain registration and NOWPayments domain checkout, cPanel delivery, pricing and Telegram admin notifications remain unchanged.

## v5.23.0 — Dynadot balance failure diagnostics
- Classifies failing legacy API3 account-credit requests (access denied, key rejected, missing USD, malformed response, network/rate limit) without exposing provider secrets.
- Admin preflight reports readable failure categories instead of a generic Unavailable message.
- Read-only check logs only safe category and HTTP status, never API keys or URLs. No change to payment or registration operations.

## v5.22 — domain setup readiness and safe checkout activation

- Owner-only read-only domain setup preflight and balance check.
- New domain payments gated on enabled live Dynadot registration and sufficient Dynadot USD prepaid credit.
- Customer registration, OTP, session handling, cPanel and existing payments preserved.

## v5.21 — Duplicate login OTP delivery guard
- Debounces duplicate form submissions, including repeated Sign in button taps.
- Serializes password-authenticated OTP issuance per account across server instances.
- Concurrent/retried sign-ins share one newly emailed code for 60 seconds, rather than sending two different codes.
- Existing session-bound pending OTPs remain verifiable during migration.
- Explicit resend after 60 seconds continues to generate a new code.
- Does not change customer onboarding, 20-minute rolling inactivity, checkout, payments or cPanel delivery.

## v5.19.0 — Domain checkout setup, payment choices, invoice/receipt history
- Fix payment-first domain checkout incorrectly blocked by the registrar registration flag.
- Require admin activation of NOWPayments checkout and editable approved crypto/network list.
- Display customer purchase history and admin receipt records. Preserve the independent one-attempt Dynadot fulfillment control.

## v5.18.0 — Payment-first domains
- Confirmed customer domain payments queue without charging Dynadot or requiring account credit at payment time.
- Admin authorizes first/only registrar attempt after funding Dynadot.
- Dedicated supplier-payment-due and estimated markup accounting, not actual wallet payouts.
- Payment/registration statuses clarified. Keeps cPanel, login, banners, navigation.

## v5.17.0 — Domain activation and settlement verification

- Fixed Dynadot domain ownership verification endpoint and response parsing.
- Added local QR checkout popup for NOWPayments domain invoices.
- Domain registration remains once-only and only after full provider settlement evidence; underpaid or uncertain payments require review.
- Displays confirmation and registrar expiry in customer domain orders.
- Admin readiness flags and recovery instructions for existing paid registrations.
- Preserved all v5.16 session, cPanel, and navigation fixes.

## v5.16 — 2026-10-24 · Nonblocking navigation & faster data loads
- Route transitions render immediately while independent fresh data loads concurrently.
- Public configuration + session load concurrently at bootstrap.
- No stale-route repaint; avoid clearing forms while editing.
- Reduce activity polling and timer work without changing the 20-minute idle deadline.
- Parallelize independent public server settings queries.
- Preserve v5.15 security and cPanel payment/delivery.

## v5.15.0 — Active sessions and stable administrator OTP login

- Changed the idle expiration from 2 to 20 minutes of **inactivity**. Active foreground interaction renews the deadline; background/phone-lock time counts as inactive time. No recurring OTP prompts while active.
- Server independently enforces rolling inactivity; the browser checks the server before revoking a possibly active session from a suspended/background tab.
- Fresh logins still require email/username + password + emailed OTP, including the same device, even after manual or inactive logout.
- Fixed the admin login/OTP redirect loop: guests remain at `/admin#/login` and enter the code at `/admin#/login-verify` without jumping through the public login. Verified admin opens `/admin#/admin`.
- OTP-pending sessions now have a separate 30-minute limit rather than expiring after the old 2-minute session inactivity, while individual OTP codes still expire after 10 minutes.
- Preserved all hosting plans, banner controls, QR checkout, direct-wallet payments, and cPanel delivery.

## 5.14.0 — 24 October 2026
- New responsive popup opens automatically after generating a payable cPanel invoice.
- Shows invoice amount, correct network, copyable receiving wallet address, and secure self-hosted scannable QR code.
- Customer submits genuine transaction ID with **Done — I have paid** and sees **Pending payment review**; administrator must verify chain payment before Pending activation.
- cPanel service becomes **Active only after delivery** of login credentials.
- Checkout submit disabled if admin has paused payments, with matching server-side gate.
- Preserved v5.12 three-step OTP customer registration/login and 2-minute inactivity logout.
- See `HOSTNOVA-V5.14-QR-PAYMENT-POPUP.md`.

## v5.12.0 — Exact 3-step registration, OTP on every login, 2-minute idle logout
- Three registration steps: name/username/email/phone; country/address; password/confirmation (no PIN), followed by email confirmation and direct dashboard access.
- A brand new emailed OTP is required after email/username plus password on **every** returning login, including the same device immediately after logout.
- Inactivity for 120 seconds fully ends the session and returns to login. Enforced by server and browser; active interaction renews the idle timer. No 20-minute refresh/unlock logic remains.
- Preserved the owner admin authentication and existing cPanel, pricing, advertising and domain/payment integrations.
- v5.11 and earlier login designs below are obsolete and kept only as history.

## v5.11.0 — standard registration & inactivity-based lock
- Restored the familiar OptiSave/OptiTrade sign-in UX: verified returning users enter email + password and continue without login OTP.
- Changed hard 20-minute access interruption into 20-minute inactivity protection; active browser use renews access through a throttled server-verified heartbeat.
- After inactivity, unlock with password OR email OTP. Existing cPanel, banners, admin controls and domain checkout preserved.

## v5.10 — Flexible 20-minute session unlock (password or email OTP)

- First login on a new browser uses email and password and does not require a fresh session-renewal OTP. New customer email activation remains a separate, one-time verification step.
- After 20 minutes, existing trusted sessions require either the current account password OR a six-digit email code, not both.
- Password renewal is bound to the remembered cookie, rate limited, and enforced server-side for client and owner/admin accounts.
- Password renewal does not log the user out, rotate the cookie, or depend on Resend. Any pending renewal OTP is invalidated.
- Improved the renewal screen with two clearly labelled methods. Other v5.9 admin/cPanel/banner/payment functionality is unchanged.

## v5.8 — 20-minute OTP access refresh

- Keep password login for first/new browser sign-ins.
- Reuse existing remembered session for seven days, but lock private pages and APIs after 20 minutes until email OTP renewal.
- Add branded access renewal email, separate six-digit code page, rate limiting, 10-minute expiry, five attempts, and resend cooldown.
- Existing users continue with the same accounts and Neon data.

## HostNova v5.7 — login display and stale asset cache fix

- Confirmed login still requires an email and password, validated again on the server.
- Disable client caching for HTML, JavaScript and CSS so deployed authentication changes are visible.
- Add an explicit build version to the entry pages and asset URLs.
- Explain that existing 7-day sessions do not ask for credentials again until sign-out.
- Preserve all existing database, owner admin, domains, payments and cPanel behavior.

# HostNova v5.6 — Password recovery popup

- Forgot Password collects the email once, opens an OTP/new-password/confirmation popup, and returns to sign-in when the password is saved.
- Added an **Enter code** path for customers who already have a code.
- Existing backend OTP validation and delivery unchanged; domain/cPanel/payment logic unchanged.
- Removed uploaded private `.env` and dependencies from the distributable ZIP.
- No production testing or live provider credentials are included.

# HostNova v5.4 — Branded Email Update

## Email design and delivery

- Added a HostNova-themed HTML email for six-digit verification OTP.
- Added a matching password-reset email.
- Added a logo PNG embedded using Resend CID (`content_id`) with plain-text alternatives.
- Kept 10-minute OTP validity, signing, attempt limits, and password recovery behavior unchanged.
- Included `HOSTNOVA-EMAIL-DESIGN-PREVIEW.html` for offline design review and unit tests for rendering and API payload.

## Unchanged

- Shared login and owner/admin routing, Neon database, Dynadot, NOWPayments, 25% markup configuration, cPanel direct crypto invoices, HostNova Balance and Telegram integration.

## Production status

Real OTP sending has been reported working with v5.3. Updated email rendering is tested locally, but the new CID logo rendering still needs a real email-client check. Real domain payment/registration has not been proven end to end.

# HostNova v5.3 — Customer account/OTP routing fix

# HostNova v5.3 — Registration & mistaken-email fix

## What was causing the loop
HostNova v5.2 automatically forced an existing, signed-in but unverified account to the Verify Email page on almost every private route. This made it appear that Register / Login could not work. In the reported screenshot the browser was already signed in to the account displaying the incorrect email address. That account was already registered in Neon.

## What is fixed
- A signed-in customer can access their own dashboard while still unverified; domain purchases remain blocked by server-side verification.
- Verify Email now has **I entered the wrong email address — correct it**. Enter the correct address and current account password, then request a NEW six-digit code. Existing OTPs are invalidated by the backend.
- Verify Email also has **Sign out and create another account**, which signs out and opens the public registration form.
- When a signed-in user clicks Register / Login, HostNova shows an explicit account-switch page instead of silently redirecting to Verify Email or dashboard.
- After successful new registration, HostNova attempts to send a real six-digit verification code using Resend if EMAIL_OTP_ENABLED=true and email sending is configured. If delivery fails, the registration is still saved and the user can retry sending after fixing delivery.
- Auth and Verify Email pages do not show the floating cart.

## Running on Windows
1. Stop the old server running on port 3000.
2. Extract the entire new ZIP into a fresh folder.
3. Put your existing PRIVATE `.env` into the folder (do not send it, and never upload it to GitHub). Preserve owner password hash and cPanel encryption key.
4. Start `OPEN-HOSTNOVA-ON-WINDOWS.bat`.
5. Open http://localhost:3000/#/verify-email if the wrong-address account is signed in. Expand **I entered the wrong email address** and enter your correct email + HostNova account password.
6. Click **Send / resend a six-digit code**. Check your real inbox and then verify.
7. To create an entirely NEW account, click **Sign out and create another account** instead; register with the correct email.
8. To test as a fresh visitor, use a new private/incognito browser window and open http://localhost:3000/#/register.

## Resend settings
Your Resend sending domain must be verified, and `.env` must include RESEND_API_KEY, EMAIL_FROM, EMAIL_OTP_SIGNING_KEY (a strong private random string), and EMAIL_OTP_ENABLED=true. If any are missing, registration still works, but domain purchases remain blocked pending email verification.

## Important
- This update does NOT delete or migrate your customer records. It uses your existing Neon database.
- Existing email/password combinations remain valid.
- All domains and financial integrations are preserved as they were in v5.2. No real domain purchase has been tested by this patch.
- Backend access still requires a valid session; verifying an email does not automatically grant admin privileges.

## v5.9.0 — 2026-10-24

- Consolidate cPanel offerings into Bulletproof cPanel ($30/month) and Bulletproof cPanel + Extra IP ($45/month); retain existing legacy orders.
- Add Admin Centre section tabs, owner-controlled monthly pricing, editable homepage/dashboard banner slides, and guarded direct cPanel payment activation.
- Add homepage Bulletproof Anti-Red messaging with acceptable-use qualification.
- Ensure changing pages or admin sections resets scroll position to the top.
- Preserve 20-minute OTP renewal behavior from v5.8 and existing domain/crypto integrations.

## v5.13.0 — cPanel payment reporting and delivery readiness
- Preserves v5.12 three-step registration, OTP on every new login, and 2-minute inactivity logout.
- Direct wallet cPanel invoices no longer attempt NOWPayments settlement or present misleading automatic verification.
- Customer submits a genuine transaction ID; admin sees the selected network, address, price, and submitted hash and must independently confirm it on-chain.
- Admin can reject an incorrect submitted hash with a reason. Rejected proofs are retained in an audit table, and customer may submit a corrected hash.
- Confirmed payment becomes `Pending`, then the owner manually delivers cPanel HTTPS URL, username and an encrypted one-time password.
- No live receiving address or delivery secret is hard-coded. Enablement requires private Render variables, at least one active wallet and an explicit admin switch.

## v5.20.0 — Pre-funded Dynadot registration and balance monitoring
- Choose Option A: maintain USD Dynadot credit; submit a single registration automatically after full verified NOWPayments settlement only when both server and owner switches permit live orders.
- Read-only admin provider balance card for Dynadot credit (legacy documented API3 read command) and NOWPayments merchant custody (not external wallet balances); refresh button, checked time, low-credit alert threshold.
- Low registrar balance preserves `paid` and unattempted state. Separate global PostgreSQL advisory lock serializes registration attempts across workers; ambiguous registrar charges remain `needs_review` and are never automatically retried.
- Fast navigation preserved: third-party balance requests load separately and do not block regular admin pages.
- Existing OTP login, rolling 20-minute inactivity timer and cPanel manual payment/delivery remain unchanged.

## 5.24.0 — Dynadot signed REST account credit
- Replaced legacy API3 balance call, rejected on the live merchant account, with a signed REST v2 `/accounts/info` read-only request.
- Parse USD credit securely, including zero, without guessing on malformed responses.
- Updated Admin diagnostic error descriptions and added mocked REST v2 balance tests.

## v5.25.0 — Telegram alerts for direct cPanel orders

- Notify the configured Telegram chat when invoices are created, transaction IDs submitted, payments independently verified, proof rejected, and panels delivered.
- Keep alerts explicitly distinct from actual payment confirmation; no passwords, full TX IDs or wallet secrets in messages.
- Add owner-only, rate-limited Telegram connection test from Admin Centre → cPanel & payments.
- Expose configured/unconfigured status without leaking tokens or chat IDs.
- Do not change domain checkout, registration, or the existing customer/admin sign-in flows.
