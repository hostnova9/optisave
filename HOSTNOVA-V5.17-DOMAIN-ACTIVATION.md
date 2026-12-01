# HostNova v5.17 — domain purchase and activation

## What this release does

- Uses Dynadot live REST v2 for **exact one-year name availability and price**. The selling price is calculated on the server from supplier USD cost and your admin-set markup; never accept a browser-provided charge.
- Creates a separate NOWPayments invoice for each domain. Customer gets a popup with the provider-issued wallet address and a self-hosted scannable QR code. The QR contains the wallet address only; it does **not** contain the correct coin amount.
- Customer payment checks and signed IPN callbacks reconcile **from NOWPayments server API**. A browser cannot declare payment successful. The invoice reference, provider ID, receiving address, currency, USD amount and received coin amount must all reconcile. Incomplete or underpaid settlement goes to **needs_review**; it never triggers auto-registration.
- For fully paid orders, attempts registration **once** with Dynadot's HMAC-SHA256 signed REST v2 API using supplied registrant contacts. A failed/uncertain attempt is **not automatically retried**.
- After registration, reads **GET /restful/v2/domains/{name}** with signing to verify the domain exists in the owner's Dynadot account (the former /info endpoint was incorrect). Stores registration/expiry dates only after proof of ownership.
- Admin **Domains → Check registry** resolves uncertain cases *only if already registered at Dynadot*; it never silently charges another registration.
- Preserves v5.16 fast navigation, cPanel delivery and manual crypto system, banners, OTP login and rolling 20-minute inactivity logout.

## Before enabling production (mandatory)

1. Deploy the latest GitHub commit to **the existing Render service**. Let Neon schema migration finish. Keep all existing secret values; do not upload `.env` or `node_modules`.
2. Set `APP_URL=https://hostnova.world`, `NODE_ENV=production` in Render.
3. Confirm `DYNADOT_MODE=live`, valid `DYNADOT_API_KEY`, `DYNADOT_SECRET_KEY`, and authorized API IP(s). **Fund the Dynadot account with sufficient wholesale USD credit**: the registrar draws from it at registration time; customer NOWPayments receipts don't automatically fund Dynadot.
4. Confirm `NOWPAYMENTS_API_KEY` and `NOWPAYMENTS_IPN_SECRET`; your NOWPayments profile should use **partially_paid** for incomplete payments rather than interpreting all deposits as finished. Authorize webhook path `https://hostnova.world/api/crypto/webhook` and enable merchant withdrawal / payout wallet as needed.
5. Keep `EMAIL_OTP_ENABLED=true`, valid Resend sending domain, OTP signing key.
6. **Before accepting customer funds** test Dynadot sandbox signed registration + GET domain details (no live charge), NOWPayments payment + IPN with your own small real invoice (a successful domain live purchase incurs a real cost). Supplier REST v2 is documented as beta and the live integration cannot be certified by offline tests.
7. Only after those checks, set BOTH server master flags in Render:
   `ENABLE_DOMAIN_ORDERS=true`
   `ENABLE_DOMAIN_LIVE_REGISTRATION=true`
   They are intentionally independent of the cPanel payments switch. Keep them `false` if production tests are incomplete.
8. Open **Admin Centre → Overview** and **Domains**. Read the readiness indicators. An indicator means configured, not that a real purchase was successful.

## Customer journey

Search exact domain → Check live availability and current quoted price → Add to cart → Checkout → verified email/registrant address → Create NOWPayments invoice → Payment popup (wallet, coin/network, QR, invoice) → Pay exact amount → Check payment → `paid` → `registering` → `registered` after Dynadot account ownership confirmed. Receipt and domain status are available from My domain purchases.

### Status meanings

- `awaiting_payment`: still waiting on provider settlement. Pressing "I've paid" never changes this by itself.
- `paid`: NOWPayments confirmed full amount; registration in queue.
- `registering`: signed registration has been attempted exactly once.
- `registered`: Dynadot confirmed the domain is present in the account.
- `needs_review`: underpayment, ambiguous invoice, provider error, registrar error, price change, or pending registry propagation. The admin must investigate; **do not create another automatic registration attempt**.

## Restrictions / remaining integrations

- Full live domain order activation is **not yet end-to-end tested using your own Dynadot and NOWPayments accounts**. No real financial transactions were initiated during development.
- Domain DNS/nameserver edits, renewal, transfers and refunds remain separate future features; until implemented, requests are handled via support and Dynadot management.
- Certain TLDs have 2-year minimums or extra contact requirements. Unsupported/changed quotes are held for review. Do not market those as guaranteed instant registrations.
- Production registrar REST API evolves. Check Dynadot's latest docs if the endpoint contract changes.

## Troubleshooting

- **Sale not offered**: check the two `ENABLE_DOMAIN_...` flags, Dynadot live key+secret, provider IP whitelist, NOWPayments and Resend variables and HTTPS; check Admin Domains / launch readiness.
- **Invoice not created**: check Render logs and NOWPayments profile; do not retry uncertain issued invoices without checking with provider.
- **Paid but not registered**: verify Dynadot funds and contact requirements, and Admin Domain order status; if Registrar domain is confirmed in account, use the admin 'Check registry' button. Never submit a duplicate registrar order.
- **Awaiting payment**: confirm correct coin/network and wait for blockchain settlement; use 'Check payment'. An IPN webhook needs public HTTPS and correct NOWPayments secret.
