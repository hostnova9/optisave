# HostNova v5.30 — Compact cPanel management + Telegram alerts across the platform

## Telegram activity notifications

The same Telegram bot credentials already used for cPanel orders now also send administrative notifications for:

- New support ticket and subsequent **customer** replies (not admin replies).
- New domain price/registration enquiries.
- Successful generation of a domain payment invoice (**not yet paid**).
- Domain payment verified with provider evidence (**registration may still be pending**).
- Completed domain registration or an uncertain registrar outcome needing review.
- Domain payment evidence requiring manual review.
- A customer's completed email verification.

Alerts deliberately omit support message subjects and contents, cryptocurrency deposit addresses, wallet secrets, passwords and OTP codes. They are delivered to the Telegram chat ID configured in Render, not broadcast to customers. Order and payment states in PostgreSQL remain authoritative: Telegram is for notifications, never authorisation. This is a best-effort service and messages can be missed if Telegram is unavailable; use the Admin Centre for auditing and payment approval.

### Setup

1. In **Render → HostNova → Environment**, keep/configure `MANUAL_CPANEL_TELEGRAM_BOT_TOKEN` and `MANUAL_CPANEL_TELEGRAM_CHAT_ID` (same ones used by cPanel notifications). Never commit tokens to GitHub.
2. Open the bot's private chat in Telegram and press **Start**.
3. Deploy the update and open **Admin Centre → Overview → Telegram activity alerts**. Click **Send test activity alert**. A successfully posted test should arrive in the configured chat.
4. Open a customer account and create a test support ticket, then respond as that customer; you should see alerts.

Optional flags: `HOSTNOVA_ADMIN_TELEGRAM_ALERTS=false` mutes new activity alerts, and `HOSTNOVA_TELEGRAM_SUPPORT=false`, `HOSTNOVA_TELEGRAM_DOMAINS=false`, or `HOSTNOVA_TELEGRAM_ACCOUNTS=false` mute individual categories. Existing direct cPanel alerts are not disabled by these settings. Leaving these flags unset means enabled with a configured bot.

The earlier **interactive** support bot feature remains disabled unless `TELEGRAM_SUPPORT_ENABLED=true` plus `TELEGRAM_SUPPORT_CHAT_ID` and `TELEGRAM_SUPPORT_ADMIN_EMAIL` are also set, and a private chat is used. It is separate from the one-way notifications; do not activate polling just to receive alerts. If using another bot to run interactive support commands, it needs its own token (the old command module currently reuses the cPanel bot token).

## Delivered cPanel orders

This release **includes the v5.29 enhancement**: active/delivered cPanel orders become compact rows with a **Manage** button. Only the selected order expands to edit its URL and username and optionally rotate its temporary password. Unpaid orders remain fully actionable; confirmed payments stay pending activation until the admin provides the initial password. Edits generate a customer dashboard notice and queue a branded email. No changes to Dynadot or NOWPayments integration.

### Deployment

Deploy the **changed-files-from-v5.28** ZIP if v5.28 is deployed; otherwise use the **complete v5.30 ZIP**. File paths inside archives must be preserved. Run `node --test` for static/unit checks. The live Telegram and Resend delivery paths require real post-deployment testing.
