# HostNova v5.22 — Domain payments and registrar activation setup

This version builds on v5.21 without changing existing customer login, 20-minute inactivity, OTP, cPanel payment/delivery or navigation logic.

## What changes
- Admin → Domains → **Domain launch · Connection checklist** has a read-only **Test domain connections** button.
- Owner-only test shows whether Render variables are present, and checks the live USD Dynadot prepaid credit (not an estimated balance). It never charges money or registers a domain.
- Brand-new customer domain invoices cannot be created while registrar live registration is disabled.
- Starting a new domain invoice now checks Dynadot prepaid credit against that domain's verified wholesale quote before asking NOWPayments to collect money. Another balance check is still performed on settlement under a shared registrar lock. The credit is not reserved by the initial check.
- Admin **Accept new domain payments** cannot be enabled while the live registration flag is off, while Dynadot balance is unavailable, or when Dynadot USD balance is zero. Existing invoices are still reconciled even when new checkout is paused.
- The NOWPayments custody-balance feature is optional and may be unavailable without affecting domain checkout.

## Configuration: Render (keep API keys and secret values private)

| Environment variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `APP_URL` | `https://hostnova.world` |
| `DYNADOT_MODE` | `live` |
| `DYNADOT_API_KEY` | Your existing Dynadot production API key |
| `DYNADOT_SECRET_KEY` | Your existing Dynadot production secret |
| `NOWPAYMENTS_API_KEY` | Your existing NOWPayments merchant API key |
| `NOWPAYMENTS_IPN_SECRET` | Exact IPN secret from NOWPayments dashboard |
| `ENABLE_DOMAIN_ORDERS` | `true` when preparing checkout |
| `ENABLE_DOMAIN_LIVE_REGISTRATION` | KEEP `false` until provider account balance, payout wallet, quote and webhook are successfully verified. Set `true` only immediately before first real paid test. |

Domain checkout also requires Neon database connectivity and verified email / Resend setup. Secret values are held only in Render, never in GitHub. `DYNADOT_SANDBOX_*` must not be used for live domain sales.

## NOWPayments
- In the merchant dashboard configure your payout wallet for collected domains and verify the correct receiving network.
- Webhook callback: `https://hostnova.world/api/crypto/webhook`.
- Match the IPN secret to Render's `NOWPAYMENTS_IPN_SECRET`.
- The public domain checkout invoice uses NOWPayments `POST /v1/payment`, with the currency/network selected by the customer and its unique invoice reference. NOWPayments creates deposit address and crypto amount. HostNova provides QR, address, receipts and order history.
- After signature validation, HostNova calls NOWPayments `GET /v1/payment/{id}` to verify status `finished`, invoice id, currency, address, and amount before marking payment paid.

## Dynadot prepaid setup
- Add USD account credit inside your Dynadot account. Keep enough for at least one domain at the verified wholesale price.
- Allow Render's outbound IP addresses in Dynadot API settings if your account requires an IP allowlist. Dynamic outbound IP restrictions can prevent access; use a supported static outbound IP or verified alternate hosting setup if needed.
- In HostNova Admin → Domains click **Test domain connections**. The Dynadot balance must show a numeric amount, even if zero. `Unavailable` means the API or account balance could not be verified, NOT that you have zero funds.
- Test a fresh domain quote using the Dynadot provider test without placing an order.

## Controlled production activation
1. Confirm Dynadot credit, live quote, NOWPayments payout destination and saved webhook URL.
2. Set `ENABLE_DOMAIN_LIVE_REGISTRATION=true` on Render and deploy.
3. Admin → Domains → choose the accepted cryptocurrencies and enable **Accept new domain payments**.
4. Use one separate verified customer account to purchase one inexpensive unregistered domain. This is a REAL money transaction.
5. Wait for NOWPayments to mark the invoice `finished` with full payment. HostNova then performs a one-time Dynadot registration from prepaid credit, and must separately confirm the name is in the Dynadot account before marking Active.
6. Verify BOTH merchant payment and Dynadot registration/expiry before accepting public orders. If the provider credit is insufficient or unavailable, the settled order stays pending registration. Any uncertain registration outcome is held for manual review; do not blindly retry.

If configuration was previously paused, turning on live registration can process existing settled paid orders that have never been submitted; review the domain order queue before enabling the flag.

### Known limitations
- No live payment or registration is performed by this package or its tests; real provider keys and a funded account are required.
- Dynadot's legacy `get_account_balance` API3 endpoint may be disallowed by account/IP policies. `Unavailable` means it must be diagnosed before taking customer funds; the code never fabricates balances.
- NOWPayments does **not** automatically refill Dynadot or split an invoice with the registrar. Prepaid account credit must be replenished periodically.
