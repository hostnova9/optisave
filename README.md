> **HostNova v5.47 — Neon Saver:** For the low-compute configuration, see `HOSTNOVA-V5.47-NEON-SAVER.md`. No customer/payment/domain data is deleted.

# HostNova v5.45.0

**Before allowing any further payments:** review `HOSTNOVA-V5.45-REGISTRATION-SAFETY.md` and resolve any paid order showing `Dynadot 400` or `needs_review`. Registration is only complete when Dynadot verifies the domain in HostNova's registrar account.

> **HostNova v5.44 update (6 November 2026):** New domain invoices use OxaPay hosted checkout when `DOMAIN_PAYMENT_PROVIDER=oxapay` and `OXAPAY_MERCHANT_API_KEY` are configured in Render. Old NOWPayments invoices remain under their original provider and should still be reconciled; cPanel uses owner-verified direct wallets. The Admin cPanel all-time accepted total from v5.42.1 is included. See [HOSTNOVA-V5.44-OXAPAY-SETUP.md](HOSTNOVA-V5.44-OXAPAY-SETUP.md) before deploying. Other historical instructions below predate this release.

# HostNova v5.39.0

[New features and Google Maps setup](HOSTNOVA-V5.38-ADDRESS-AND-DOMAIN-INVOICE-LIFECYCLE.md)

**HostNova v5.37** — Administrator event timestamps and recent activity. See `HOSTNOVA-V5.37-ADMIN-TIMESTAMPS-ACTIVITY.md` for release notes and deployment steps.

**Latest release: v5.36 (customer registration links and public routing).** See `HOSTNOVA-V5.36-REGISTRATION-NAVIGATION-FIX.md`.

**Latest release: v5.33** — Login OTP / session UX fixes. See `HOSTNOVA-V5.33-LOGIN-OTP-AND-SESSION-UX-FIX.md`.

**Latest complete release: v5.32 — Render startup fix for `ownerOnly` middleware.** See `HOSTNOVA-V5.32-RENDER-STARTUP-FIX.md`. Includes all features from v5.31 and earlier.

**Current complete release: v5.31 — flexible cPanel login URLs.** See `HOSTNOVA-V5.31-FLEXIBLE-CPANEL-LINKS.md`. All v5.30 features are included.

**v5.30:** Administrative Telegram notifications for customer support and other platform events; delivered cPanel orders collapse to Manage rows. See `HOSTNOVA-V5.30-CUSTOMER-SUPPORT-TELEGRAM.md`.

**v5.28:** cPanel payment/activation email notifications and Admin Message Centre email delivery improvements. See `HOSTNOVA-V5.28-EMAIL-MESSAGE-DELIVERY.md`.

## Latest update — HostNova v5.27

See `HOSTNOVA-V5.27-USERS-MESSAGES-1H-SESSION.md` for admin user management, in-app customer messaging, and one-hour rolling inactivity logout.

## v5.26: saved cPanel invoices
Unpaid cPanel invoices now reappear in the account-backed cart and checkout after session logout / fresh OTP login. See `HOSTNOVA-V5.26-CPANEL-INVOICE-RECOVERY.md`.

> **v5.25** Telegram alerts for direct cPanel orders: see `HOSTNOVA-V5.25-TELEGRAM-CPANEL-ALERTS.md` (optional Render bot token + chat ID; owner-only test button).

> v5.22 domain checkout launch checklist: see `HOSTNOVA-V5.22-DOMAIN-PAYMENT-SETUP.md`.

## HostNova v5.20 — Option A / pre-funded registrar + balances

HostNova uses Dynadot prepaid USD credit for domain registration. NOWPayments verifies customers' crypto purchases, then (when `ENABLE_DOMAIN_LIVE_REGISTRATION=true` (new invoices separately need the Admin → Domain Checkout switch)) HostNova checks the real Dynadot balance before making one registrar purchase request. A success is reported only after registrar ownership is independently confirmed. Low prepaid credit keeps a fully-paid order pending, without attempting a registration; a background sweep resumes unattempted orders when funds are available. Uncertain supplier outcomes require admin investigation and are never blindly retried.

Admin Centre → Domains and Finance include an on-demand read-only provider balance monitor: available Dynadot USD credit, NOWPayments *merchant custody* balances (if enabled for your account), last-refresh time, and adjustable low-credit warning threshold. NOWPayments custody balances do not reflect funds already paid out to external wallets. No funds are automatically transferred between NOWPayments and Dynadot. All third-party API keys remain server-side.

Read `HOSTNOVA-V5.20-PREPAID-DOMAIN-BALANCES.md` for exact configuration and test steps. Older v5.18-v5.19 payment-first documentation is historical and no longer the selected operational approach.

## v5.14 update

The cPanel invoice now opens a receiving-wallet / QR checkout popup; after the customer submits a transaction ID, payment stays under review until independently verified by the admin. The service only becomes Active after credentials are delivered. See `HOSTNOVA-V5.14-QR-PAYMENT-POPUP.md`.

> **v5.13 update:** [Direct cPanel payments & secure owner delivery](HOSTNOVA-V5.13-CPANEL-PAYMENTS-AND-DELIVERY.md). This preserves three-step registration and a fresh email OTP on every new login. Live cPanel checkout stays disabled until configured through Render and Admin Centre.

# HostNova v5.15 — Current authentication and hosting release

**IMPORTANT: v5.15 keeps OTP on every fresh login, and applies a 20-minute rolling inactivity timeout (not periodic OTP renewal).**

Registration has **exactly three steps**: (1) full name, username, email and phone; (2) country and address; (3) password and confirm password, **without a transaction PIN**. New users verify the emailed six-digit code and enter the dashboard immediately.

Every subsequent login — even the same browser immediately after logout — requires **email/username and password, followed by a NEW emailed six-digit OTP**. Private customer and administrator pages/API routes are blocked until verification succeeds. Twenty minutes of inactivity signs the user completely out and sends them to the login page. The following login always needs credentials and fresh email OTP. **There is no forced logout every 20 minutes while actively using the website.**

See [`HOSTNOVA-V5.15-ACTIVE-SESSION-ADMIN-FIX.md`](HOSTNOVA-V5.15-ACTIVE-SESSION-ADMIN-FIX.md) for the latest login flow and live test checklist. Existing customer data, cPanel prices, admin controls, Dynadot and NOWPayments integrations remain intact. Earlier v5.8–v5.11 authentication notes in other files are retained only for historical reference and should not be deployed.

## Windows installation

1. Extract the entire ZIP into **one NEW folder**. Do not place files inside an older HostNova project.
2. Copy `.env.example` to a new `.env`. Never upload `.env` or API keys to GitHub.
3. Copy in the NEW / ROTATED private Neon, Dynadot and admin settings as needed. Never put two DATABASE_URL entries in `.env`.
4. Install Node.js 20+ and run `OPEN-HOSTNOVA-ON-WINDOWS.bat`. The starter installs missing npm packages.
5. Visit http://localhost:3000/ (storefront). You may search domains without signing in.
6. Visit http://localhost:3000/#/register to register, or http://localhost:3000/#/login to sign in. A private customer dashboard is protected by a server session.
7. For the owner: run `SETUP-OWNER-LOGIN.bat` locally to set the owner email/name and secure password hash. Sign in through the SAME `/login` form; after email OTP confirmation the owner goes to `/admin`, a completely separate panel.
8. Verify http://localhost:3000/health reports database connected.

The homepage deliberately does **not** display a fake customer dashboard or a floating checkout cart. Only a legitimate logged-in customer sees `My dashboard`. Logout clears the server session.

## Services & responsibility

**Domain buying:** Dynadot live search/recheck and USD cost, administrator-editable default 25% markup, NOWPayments cryptocurrency invoice and signed callback, independently fetched provider confirmation, registration through Dynadot signed REST v2, status in My Domain Purchases and a printable invoice/receipt. Domain purchase switches default to OFF. Payment completion alone never marks a domain Registered.

**cPanel Hosting:** HostNova is the provider. Monthly invoice + direct administrator-configured crypto deposit address, independent payment verification, Pending status and admin delivery of account credentials. NOWPayments is **not** used for cPanel hosting; the legacy hosting gateway remains off.

**Email:** Resend delivers real verification and customer password-reset codes ONLY after your verified sender, API key, and strong OTP signing key are configured. The owner account uses private env credentials and cannot reset password via public email.

**Admin:** domain markup and hosting prices can be edited under admin settings. Support and Telegram integrations remain in the source. There is no admin link in the customer sidebar.

## Production gates

Live domain payment requires ALL: Neon connected; HTTPS site on hostnova.world; `NODE_ENV=production`; Dynadot production API Key **and Secret**; verified Dynadot account balance; NOWPayments API key + IPN secret + payout wallet; Resend sender and OTP config; and deliberate opt-in with `ENABLE_DOMAIN_ORDERS=true` + `ENABLE_DOMAIN_LIVE_REGISTRATION=true`. Do not turn these on before completing one supervised real payment-to-registration test. The Dynadot REST API is currently labelled beta by Dynadot and may change.

See `LAUNCH-GUIDE.md` for exact environment values, domain payment verification and outstanding go-live checks.

## Security

No `.env`, API keys, database URL, customer records or `node_modules` are included in this ZIP. Your previously uploaded ZIP DID contain `.env`; rotate the exposed Neon, ResellerClub and Namecheap credentials and replace other exposed secrets before public deployment. Never send a screenshot of the `.env` file.

## Test status

`npm test` runs mocked/local unit tests, covering domain signature creation, pricing, invoice states, OTP primitives and authorization routes. This release was not connected to your private Dynadot, NOWPayments, Resend, Neon or hosting account. Live provider operations and real payment-to-domain-delivery are **NOT yet end-to-end verified**.

## cPanel and Admin Centre (v5.9 features retained)

Two owner-controlled monthly Bulletproof cPanel packages ($30 and $45) replace the older public plans. Use the standalone `/admin` page to manage service plans, direct cPanel checkout, banners, domain operations, revenue and settings. See `HOSTNOVA-V5.9-BULLETPROOF-ADMIN-GUIDE.md` for safe deployment and payment-testing instructions. Live crypto payments are not end-to-end verified by the unit tests.

## v5.16 navigation performance
See `HOSTNOVA-V5.16-SPEED-UPDATE.md` for deployment and verification.

## v5.17 domain activation

See `HOSTNOVA-V5.17-DOMAIN-ACTIVATION.md` for the Dynadot + NOWPayments checkout, signed registrar verification, safety checks, rollout and manual review process. Live registration is gated by two explicit Render flags and requires provider-funded real-world testing before customers pay.


HostNova v5.39 operational details: `HOSTNOVA-V5.39-CART-CHECKOUT-AND-MINIMUM-FIX.md`.
