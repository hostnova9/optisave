# HostNova v5.24 — Dynadot account-credit fix

The v5.23 diagnostic displayed `[LEGACY_API_REJECTED]` because the deprecated Dynadot API3 balance command was rejected, **not** because the account has a $0.00 balance.

## Change

`lib/dynadot.js` now reads the account's balance from the signed Dynadot REST v2 endpoint `GET /restful/v2/accounts/info`. It uses the existing `DYNADOT_API_KEY` and `DYNADOT_SECRET_KEY` from Render. The response parser supports verified `balance_list` USD entries and the USD `account_balance` field, including `0.00`. It never assumes a failed request means zero credit. It does not fall back to API3.

Server diagnostics now refer to REST v2 access and missing signature key rather than sending the administrator back to the legacy allowlist.

## Deploy and test

1. Upload the changed files and commit; deploy the latest commit to Render.
2. Check `DYNADOT_MODE=live`, `DYNADOT_API_KEY`, `DYNADOT_SECRET_KEY` are still set, without revealing their values.
3. Admin Centre → Domains → **Test Domain Connections**, then Finance → **Refresh Balances**.
4. If the response contains a verified zero balance, HostNova should show `$0.00`; insufficient credit should prevent payable domain invoices until funded. Any error remains an error, not a false zero.
5. If the REST request fails, inspect the **HTTP/status category** in the Admin Centre, and check server logs without exposing secrets.
6. Keep `ENABLE_DOMAIN_LIVE_REGISTRATION=false` and new domain payments paused until a real live quote, supplier funding, NOWPayments verification and registration have been tested.

The REST API call is read-only; it does not purchase a domain or withdraw money. No account credit is needed to test connectivity. Local mocked tests are not confirmation that Dynadot accepts the live production credentials.

Your cPanel workflow, 3-step sign-up, OTP on every fresh login, and 20-minute rolling idle logout were not modified.
