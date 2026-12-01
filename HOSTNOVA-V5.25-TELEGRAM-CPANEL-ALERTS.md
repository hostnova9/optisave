# HostNova v5.25 — Telegram Alerts for cPanel Orders

This version extends the Telegram cPanel alert hooks already present in HostNova v5.24.

## Setup on Render

Set two **private Render environment variables**:

- `MANUAL_CPANEL_TELEGRAM_BOT_TOKEN` = bot token issued by BotFather
- `MANUAL_CPANEL_TELEGRAM_CHAT_ID` = numeric ID of your own Telegram chat (or private group where the bot has been added)

Both variables already exist in `.env.example`. Never put live values in `.env.example`, GitHub or screenshots.

For personal messages: open your bot in Telegram and tap **Start**. The bot cannot initiate messages to an account that has never started it.

To obtain a chat ID: open the bot, send `/start`, then inspect `https://api.telegram.org/bot<TOKEN>/getUpdates` privately. Look for `message.chat.id`. If your bot has webhook-based processing enabled, use a trusted ID lookup in your own bot administration instead of interfering with an existing webhook. **Do not share a screenshot of this URL because it contains your token.**

On Render: HostNova web service → Environment → Add/Update both variables → Save, deploy. No new webhook is needed for outgoing Telegram alerts.

## Test from HostNova Admin

1. Log in to `https://hostnova.world/admin`.
2. Open **cPanel & payments**.
3. Check the **Telegram cPanel alerts** status.
4. Click **Send test Telegram alert**.
5. Confirm a test message arrives in the selected Telegram chat.

The test is rate-limited to 4 requests per 15 minutes per source IP. If it fails, ensure the bot was started and chat ID is correct, and inspect Render logs without posting secrets.

## Automatic alert events

- A customer creates a cPanel invoice. **Not paid.**
- A customer submits a blockchain transaction ID. **Not yet verified.**
- An owner confirms the payment independently on the correct chain. **Pending delivery.**
- An owner delivers/updates the cPanel login information. **Active.**
- An owner returns incorrect payment proof for correction.

Alerts include safe identifiers (invoice, package, amount, requested website, network), with a link to the Admin Centre. They **never include** cPanel passwords, private keys, receiving wallet secrets or full blockchain transaction hashes.

Telegram alerts are best-effort; delivery errors are logged without cancelling customer orders. The PostgreSQL admin queue remains the system of record. Telegram messages are not evidence of payment. cPanel verification and activation remain manual, entirely independent of NOWPayments domain payments.

## Security and preservation

- Owner role required to trigger a test.
- Bot token and chat ID remain server-only; neither is returned by APIs.
- Existing login (3-step registration, fresh login email OTP, rolling 20-minute inactivity logout) is unchanged.
- Existing cPanel $30/$45 plans, manual direct-wallet verification, panel delivery, Dynadot/ NOWPayments domain checkout and balance monitor remain unchanged.
