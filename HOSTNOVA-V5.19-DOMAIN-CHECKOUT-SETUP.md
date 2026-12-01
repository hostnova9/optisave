# HostNova 5.19 — Option B domain checkout and owner payment choices

## What's different from 5.17

- Admin Centre → Domains now contains a **NOWPayments domain checkout** control. You choose supported payment coins/networks and enable or pause new invoices. No cPanel crypto wallet is used for domains.
- `ENABLE_DOMAIN_ORDERS=true` remains a server-side master switch. `ENABLE_DOMAIN_LIVE_REGISTRATION` can remain `false` while customer checkout is tested: **payment creation and registration are different actions**.
- Checkout re-checks a domain's live Dynadot availability/wholesale price; the customer selects an approved NOWPayments crypto/network; NOWPayments produces the exact amount/address. A generated invoice appears in a popup.
- Customer purchase history is under **Domain centre → My domain payments, invoices & history**. Printable invoice becomes a payment receipt only when NOWPayments really confirms funds. Admin → Domains shows provider references and printable admin records.
- A received payment becomes `Paid — Registration pending`, not Active. **Dynadot has NOT been paid by NOWPayments**; you still need to pay Dynadot from collected proceeds and authorize registration. A payment is not a reservation.
- Previous pending invoices continue reconciling even if new domain checkout is later paused.

## Setup

1. Render environment: keep real secrets private. Set `DYNADOT_MODE=live`, `ENABLE_DOMAIN_ORDERS=true` and verify `DYNADOT_API_KEY`, `DYNADOT_SECRET_KEY`, `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, `APP_URL=https://hostnova.world`, working `RESEND_API_KEY`, email OTP and `NODE_ENV=production`. **Do NOT switch `ENABLE_DOMAIN_LIVE_REGISTRATION=true` until you're ready to perform real charged registrations.**
2. NOWPayments merchant panel: set the wallet you want to *receive payouts into*. HostNova does not supply the payout wallet or transfer wholesale directly to Dynadot. Ensure selected coins are available in your provider account.
3. Admin → Domains → Domain checkout · NOWPayments: choose customer coins/networks and activate new invoices only after verifying your refund and supplier funding procedure.
4. In a test customer account, recheck a genuinely available inexpensive domain. Generate invoice and inspect QR/address and printable order invoice. **Do not send actual money until able to fulfil or refund the purchase.**
5. After a real settled payment: Admin → Domains shows paid status; fund your Dynadot account via an authorised method from your customer receipts. Set `ENABLE_DOMAIN_LIVE_REGISTRATION=true` only once provider registration flow is tested, then choose `Register after funding`. Domain becomes Active only after confirmed registry ownership.

## What is NOT automated

NOWPayments does not automatically split each domain payment between Dynadot and HostNova through these credentials. Estimated 25% markup is a ledger calculation **before** fees, not a transferred wallet balance. Please do not advertise instant domain registration while using manual supplier funding.
