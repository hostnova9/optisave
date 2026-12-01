# HostNova v5.37 — Administrator timestamps & customer activity

This release builds on **v5.36** and keeps existing HostNova domain, cPanel, OTP, Telegram, wallet, finance, and customer-registration features.

## What was added

- **Admin Centre > Overview > Recent customer activity:** newest support requests, new cPanel invoices, manually confirmed cPanel payments, cPanel account activations, domain invoices and registrations, domain enquiries, and new customer accounts. Events are read from saved database timestamps. Clicking **View** opens the relevant section; **Refresh** reloads the list. The Overview auto-updates its activity list approximately every 90 seconds while visible.
- **Time and date on support tickets:** exact original received date/time, separate from the last updated time; each customer/admin reply displays its own send time. Tickets remain sorted by most recent update.
- **Time and date on cPanel orders:** initial order/invoice time, payment verification and account activation time when available. Collapsed activated cards still have a **Manage** button.
- **Time and date on domain orders and enquiries:** when the invoice/request arrived, and when registration completed (if applicable).
- **Time and date on customer records, sent messages and previous hosting orders.**
- **Current Lagos time** in the Admin Centre heading and on the Overview. This is a clock, not the event timestamp.

## Timezone integrity

PostgreSQL retains **timestamptz** timestamps (normally serialized in UTC). The browser displays all admin event times in **Africa/Lagos (WAT, UTC+01:00)** with both date and time, for example `27 Oct 2026, 12:30 am WAT`. HTML `<time datetime="...">` retains the actual ISO UTC instant. Existing records retain their original timestamps; no synthetic or inferred historical event timestamps are added.

When a particular milestone was never recorded (for example, an unactivated cPanel), the UI does not claim a time for it. The new timeline is **read-only**, restricted to signed-in administrators and never charges a payment provider or registrar.

## Deployment

1. If HostNova **v5.36** is already on GitHub, upload the **Changed Files** ZIP and preserve the paths. Otherwise use the full ZIP.
2. Commit to your existing private HostNova GitHub repository and let Render deploy.
3. No additional API credentials or Neon database migration are required. Existing `created_at`, `updated_at`, `verified_at`, `delivered_at` and `registered_at` fields are reused.
4. Once Render shows **Live**, open your regular `/admin` page. On **Overview**, check *Recent customer activity*. Open **Support** to see when each ticket arrived; open **cPanel & payments** or **Domains** to see purchase/order timestamps.
5. Timestamps that predate this change should also show correctly where saved event fields exist. Live use and database integration still require verification after deployment.

## Local testing

`node --test` — 205 tests passed, including v5.37 timestamps and protected activity endpoint checks. JavaScript syntax checks also passed. Tests are local and cannot establish that your deployed Render/Neon stack has run successfully.
