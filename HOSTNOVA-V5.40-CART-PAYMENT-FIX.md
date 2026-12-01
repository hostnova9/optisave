# HostNova v5.40 — Paid cart cleanup, cancel/remove menu, invoice recovery

Built on the existing HostNova v5.39 complete source, preserving the Dynadot prepaid-credit (Option A), NOWPayments domain checkout, direct-wallet cPanel subscriptions, email OTP, admin controls, Neon records, and payment security.

## Changes in this build

1. **Paid and reported-payment items leave the shopping cart.** Registered/paid domains are not selectable cart items. Domain orders remain permanently visible in Domain Centre. For cPanel, a customer-supplied blockchain transaction hash moves the order to **pending verification** in cPanel order history; it is no longer misleadingly shown as an unpaid invoice in the shopping cart. The hash does **not** prove payment. Admin must independently verify it on-chain before activation.
2. **Three-dot menus (`⋮`) work for cart entries.** Unpurchased domain selections can be removed without payment. Unpaid domain NOWPayments invoices can be cancelled only when provider status confirms no started/settled transfer. Unpaid cPanel invoices can be cancelled only before submitting proof and with confirmation that no funds were sent. An already expired domain invoice can be hidden from the cart while remaining in Domain Centre / accounting records. No coin transfers are reversed or refunded by hiding/cancelling.
3. **Cart Refresh ↻** fetches the current server-owned domain and cPanel records so stale states can be reconciled immediately. Unpaid domain invoice cards now include **Check payment ↻**, calling the existing NOWPayments reconciliation endpoint, which can move a confirmed-paid domain out of the active cart. The existing periodic signed-webhook and server reconciliation remain authoritative.
4. **Checkout errors are easier to diagnose.** The v5.39 minimum-amount preflight is preserved; customer payment errors now distinguish merchant authentication/permission errors from amount/coin selection errors. Admin Centre's Domain orders section displays the sanitized stored rejection code/status. Small promotional domain prices may fall BELOW NOWPayments' current minimum for a payment coin/outcome pair; in that case a provider payment cannot be created, and HostNova must not show an invalid address.
5. A zero-item cart now clearly says **Your cart is empty**; no historical paid records are deleted.

## Deployment

Use the **complete ZIP** when updating the entire application, or the **changed-files ZIP** when updating the matching v5.39 deployment. Preserve your existing private environment variables, database, Dynadot account credit, NOWPayments merchant settings and webhook secret. Upload the files to your private repository (do not commit a live `.env`). Redeploy your Render service. Confirm the HTML build meta tag reads `5.40.0`; its CSS/JS file references include the version to bypass stale browser caches.

## Safe test procedure

1. Log in as a customer. Add a new **unpaid** domain selection and verify `⋮ → Remove from cart` works.
2. If a new **genuine** invoice exists, open the cart and verify `Continue payment`, `Check payment ↻` and `⋮ → Cancel unpaid invoice` are visible. Do **not** cancel an invoice after sending cryptocurrency. Cancel through the provider-verified workflow only.
3. Check a known **verified-paid** domain: it must be absent from the cart, and present in Domain Centre history. If still pending, use **Check payment** or Refresh. A payment sent but not settled can still be pending.
4. Generate a cPanel direct-wallet invoice. Before payment, the cancellation menu is visible; after submitting a genuine TX hash, it should leave the unpaid cart and be visible as **pending verification** on cPanel hosting. Only admin verification moves it to paid.
5. Try a domain using an accepted payment coin, after ensuring the domain checkout Admin Centre flags are on, live Dynadot account credit is sufficient, NOWPayments API key/IPN secret and payout wallet are valid, and the exact domain has a live valid quote. If the payment minimum or provider rejects the request, the new error should distinguish the cause; inspect sanitized diagnostic in Admin Centre.
6. Check that a 30-minute expired domain invoice can be hidden from the cart, and remains in historical records for payment reconciliation. New unpaid cart selections can expire after 24 hours as before.

**Validation:** Node syntax checks and 225 local automated tests passed. No live crypto transfer, Dynadot purchase, Render deployment, or webhook delivery was performed; therefore real checkout cannot be certified from this ZIP alone. If a provider returns an unknown/ambiguous invoice-creation result, HostNova retains a needs-review record instead of risking duplicate charges. Do not send cryptocurrency to cancelled, expired or unverified addresses.
