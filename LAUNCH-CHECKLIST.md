# HostNova v4.5 — Dynadot REST v2 search and diagnostics

**Fix:** Generic “Request could not be completed” during domain search in v4.4 was hiding Dynadot API failures. v4.5 uses Dynadot REST v2 for read-only search and TLD prices, and shows an unavailable-price notice instead of failing the whole search when the supplier is unavailable. Dynadot is the only registrar.

**First run:** Make a NEW folder, copy your existing private `.env` from v4.4 only if it contains your corrected/rotated Neon URL and keys (and do not change `MANUAL_CPANEL_SECRET_KEY`). Set `DYNADOT_MODE=live` and `DYNADOT_API_KEY=...` for a PRODUCTION key. The optional `DYNADOT_SECRET_KEY` is not needed for read-only price searches. Never paste keys in screenshots or GitHub.

**Debug:** Double-click `CHECK-DYNADOT-CONNECTION.bat`. It prints whether the read-only availability check and domain-pricing API succeed, plus an HTTP code or a safe reason. 401 generally suggests a key/environment problem, 403 IP or account permission, 429 a temporary rate limit, and a connection timeout a network problem. In your Dynadot account, check Tools → API and whitelist the Windows computer's public IPv4, then allow propagation time.

**Run:** Stop port 3000 on the old project, run `OPEN-HOSTNOVA-ON-WINDOWS.bat` from the new folder and search domains. No registration or charge occurs. Database connection is separate from Dynadot: `/health` can report connected while registrar pricing fails.

**Safety:** Domain purchasing and automatic registration remain disabled by default. REST v2 read-only lookups are newly implemented but were not tested against your private production account. The older legacy order-writing implementation is not production-approved; do not enable order registration flags until fully upgraded and tested. If a name has no verified price, display "Price unavailable" and do not charge. Keep existing database and encrypted cPanel access credentials intact.

# HostNova v4.4 Launch Checklist
[ ] Rotate all credentials shown in prior screenshots, including Neon password and disabled suppliers' keys.
[ ] Create clean `.env` from `.env.example` — do NOT copy the older v3 `.env`.
[ ] Verify existing Neon accounts and `/health`.
[ ] Connect Dynadot SANDBOX key; run `CHECK-DYNADOT-PRICES.bat` (catalogue) and `CHECK-DYNADOT-DOMAIN.bat` (one selected name).
[ ] Configure LIVE Dynadot key; confirm account USD first-year and renewals with checker (not sandbox).
[ ] Confirm price for actual searched domain at checkout; do not bill unavailable or premium domains without special handling.
[ ] Connect production NOWPayments for DOMAIN sales and verify signed payment and settlement.
[ ] Implement/test customer email OTP, registrant contacts, funded supplier account and safe registration reconciliation.
[ ] Test direct cPanel invoice & admin confirmation separately, with protected addresses, repeat payments, and refunds.
[ ] Test HTTPS hostnova.world, customer dashboard, renewal handling, email and backups.
