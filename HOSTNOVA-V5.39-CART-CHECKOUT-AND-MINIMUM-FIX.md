# HostNova v5.39 — Cart actions, real quotes, and NOWPayments invoice diagnostics

## Why the checkout display previously showed `$0.00 + quotes`

Dynadot quotations live in the browser's temporary search results. After a customer returns to a saved cart or reloads the page, the cart selection persists but the temporary quote does not. v5.39 reloads exact Dynadot quotes on checkout, displays **Live quote pending** rather than a misleading `$0.00`, and offers a **Refresh live price** action. Checkout separately rechecks the live domain availability and registrar price on the server. No price is invented.

## Payment creation may fail on promotional domains

A `.site` with a low Dynadot registrar cost can produce a retail price below the **minimum payment amount for the cryptocurrency and payout pair** enforced by NOWPayments. This is especially likely for Bitcoin payments for small invoices. This is a possible reason for the reported failure; production logs have not been seen.

The new code calls NOWPayments' read-only `/v1/min-amount` for the selected payment coin against the configured payout coin and fixed-rate mode. When NOWPayments provides a USD equivalent minimum and the total is too small, HostNova shows the current threshold and **does not create a payment or an order**. If NOWPayments explicitly rejects invoice creation, the order is marked `failed` instead of permanently locking the domain in `needs_review`. Uncertain server/network outcomes still require support review before any retry to prevent duplicate payments or domain registration.

**Merchant payout coin:** by default HostNova checks against BTC, consistent with your current NOWPayments BTC payout wallet. If you change the payout cryptocurrency, set `NOWPAYMENTS_PAYOUT_COIN` on Render to the coin code NOWPayments uses for your actual payout (for example `ltc`). Keep the merchant wallet selection and the environment setting aligned. This variable is optional with BTC.

## Cart and order actions

- A **three-dot (`⋮`) menu** on each domain selection offers *Remove from cart* without any payment.
- An *unpaid domain invoice* offers **Continue payment** plus `⋮ → Cancel unpaid invoice`. The server checks NOWPayments status before cancellation; a payment that has started or settled cannot be cancelled by the customer.
- An *unpaid cPanel direct-wallet invoice* offers `⋮ → Cancel unpaid cPanel invoice`, requiring confirmation that no cryptocurrency has been sent. If a proof/transaction has been submitted, or the payment was verified, support review is required.
- After a domain invoice is created, its domain no longer remains a separate checkout selection. The existing payable invoice is kept in Neon and can be resumed after logout/browser close. Duplicate requests for the same pending domain invoice return the **same** invoice instead of generating a new payment address.
- After verified payment or registration, the item disappears from the **active** cart; records remain in **Domain Centre** and finance history. The customer cart checks server-owned payment status approximately every 45 seconds while visible. CPanel orders similarly leave the active unpaid invoice area only after manual confirmation, not merely after a user says they paid.
- Domain invoices have the existing 30-minute HostNova payment window and browser cart selections expire after 24 hours. These actions **never erase accounting records**. NOWPayments may keep its own provider payment alive longer, so late funds must be reconciled by staff.

## What changed in source

- `public/app.js`: cart reconciliation, quotes, menus, and safer form notices.
- `public/dashboard-v3.1.css`: three-dot menus.
- `server.js`: reused invoices, minimum precheck, safe provider rejection errors, cPanel unpaid-invoice cancel API.
- `lib/nowpayments.js`: current minimum-amount lookup and safe provider rejection classification.
- `public/index.html`, `public/admin.html`, package files and tests: build number and regression coverage.

## Critical verification after deployment

1. Sign in as a test customer. Put a `.site` name in your cart, refresh the page and return to checkout. The preview must not imply a $0 cost. Use **Refresh live price**.
2. Select BTC to test the provider minimum preflight. A too-small invoice must show a clear message and **must not issue a deposit address**. Do not send funds or repeat a failed payment without checking Domain Centre.
3. Open `View cart`: check `⋮ → Remove from cart` on an unpurchased domain, `⋮ → Cancel unpaid invoice` for a brand-new unpaid invoice, and `⋮ → Cancel unpaid cPanel invoice` with no payment made.
4. Confirm saved unpaid invoices survive logout; paid/activated orders leave the active cart and remain in permanent Domain Centre / cPanel order history.
5. Only after a successful first real NOWPayments payment, authenticated webhook, Dynadot registrar registration, and customer activation should you advertise public live domain checkout.

## Safety

Do not send cryptocurrency to a cancelled, expired or unverified address. `All-Strings` on NOWPayments webhook settings is a provider configuration option; it is not a customer payment error. HostNova must validate payment notifications and verify actual paid amounts independent of that UI setting.

Local automated tests and syntax checks pass. **No live NOWPayments payment, Dynadot registration, or production Render deployment was performed in this environment.**
