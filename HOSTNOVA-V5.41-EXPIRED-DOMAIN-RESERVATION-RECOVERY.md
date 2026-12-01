# HostNova v5.41 — Blocked domain checkout / safe expired-invoice recovery

## Why the screenshot shows "outstanding checkout or registration"
This message is raised **before** NOWPayments invoice creation and minimum-amount checking. It means the requested domain already has an active/review-needed `domain_orders` row in the HostNova Neon database. If a previous invoice belongs to the same customer account and is still payable, it is reused; if the existing order belongs to another account or is under review, HostNova refuses to create a second invoice to avoid competing purchases and duplicate charges. It is NOT proof of a $3 NOWPayments minimum.

## What v5.41 changes
- At checkout, if a conflicting invoice is more than 30 minutes old and still marked `awaiting_payment`, HostNova checks the original NOWPayments invoice by its saved ID, original order reference, pay currency, destination, and USD amount. Only a confirmed not-started/closed invoice can transition from active to `expired`, freeing the unique domain slot. Order history is retained. If the provider is unreachable, the invoice is ambiguous, or a payment has started or completed, it remains blocked for review. No new payment is created in that case.
- In Admin Centre → Domains → Recent domain orders, an expired unpaid order shows **Check expired payment & release if safe ↻**, so the owner can resolve old orders associated with another test/customer account without deleting payment records. This button uses the same live-provider checks and cannot override an active payment or registration.
- A valid unexpired invoice from the SAME customer still returns its existing payment instructions, never a second payment address. If the existing checkout is from another account and is not yet expired, it remains reserved for its 30-minute window; customers may not delete each other's invoices.
- Late cryptocurrency payments received after an invoice expires or is cancelled remain in a separate `late_payment_review` state, avoiding collision with a newer domain order. This state requires human refund/support investigation and never automatically registers the old domain.
- Improves conflicting domain checkout wording so customers are not falsely told that NOWPayments has declined their payment.
- Keeps v5.40 cart remove/cancel menus, payment status refresh, paid-cart cleanup, cPanel flow, Dynadot credit and NOWPayments settings unchanged.

## For the screenshot today
1. In Admin Centre → Domains, find the **exact domain** that failed. Read the account, invoice reference, status, payment status and date.
2. If it is awaiting payment within 30 minutes, use the original customer's Domain Centre to continue payment or cancel safely. Another account cannot take over the same domain during the live payment window.
3. If it is awaiting payment and the 30 minutes have passed, v5.41 will recheck and release it when NOWPayments confirms no funds started; the administrator can also use the new safe recheck button.
4. If it says `paid`, `registering`, `registered`, `needs_review`, or `late_payment_review`, **do not delete** the record. Confirm the payment with NOWPayments and the registrar status with Dynadot, and handle the issue before issuing another payment request.
5. Only when this duplicate-order issue is resolved do we test whether a **$3 domain** meets the chosen coin's live payment minimum; these are separate failure points.

## Deployment
Update from v5.40 using changed files or install the complete v5.41 ZIP. Leave Neon and Render environment settings untouched, never upload `.env`. Confirm the browser document build is `5.41.0`. No destructive database migration is included; this change uses existing statuses and fields.

## Testing and limits
232 local Node automated tests pass, including unpaid expiry vs in-flight/settled provider, missing payment IDs, mismatched invoice identity, and provider outage. There has been no live NOWPayments transaction, Dynadot registration, or deployment to hostnova.world; verify the live checkout after deployment. NEVER send crypto to an expired/cancelled invoice.
