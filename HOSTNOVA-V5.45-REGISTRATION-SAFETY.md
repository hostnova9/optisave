# HostNova v5.45 — registration safety and paid-order notifications

Built on **v5.44.3**. Includes the earlier Message Centre diagnostics fix, OxaPay invoice integration, prepaid Dynadot flow, cPanel all-time confirmed payment total, and checkout guidance.

## Important: paid `workspacegooglemeet.online` order

The screenshot dated November 10, 2026 shows OxaPay `finished` but Dynadot HTTP 400 `REQUEST_REJECTED`, and HostNova order `needs_review`.

1. **Pause new domain invoices immediately:** Admin Centre → Domains → Domain checkout → untick **Accept new domain payments** and save. Preserve all existing orders and invoices. Pausing new checkout does not stop existing payment reconciliation.
2. Verify the original OxaPay transaction is actually settled, and verify the **exact matching** invoice ID, amount, and domain order. An invoice/receipt alone is not evidence of successful registration.
3. In Dynadot, check the domain and recent registrar account orders before taking any action. Do not blindly submit another registration: a timeout or uncertain response can hide a completed charge. Use the API logs / Dynadot support to determine what was invalid in the original registration request.
4. If the domain is in your Dynadot account, use **Admin → Domains → Check registry**; this can mark an already-registered paid order active without submitting another charge.
5. If not registered, fix the exact Dynadot problem and plan recovery with the customer. If you cannot deliver the registration, arrange a refund through an appropriate supported/manual process; **HostNova does not issue refunds automatically**.
6. Once corrected and paid cases are reviewed, reopen new domain invoices using the explicit confirmation in Admin Centre. Test again only after proving the request is valid.

## What changed

- Registrar HTTP 400 errors are classified into **safe diagnostic categories** (e.g. invalid contact, invalid postal code, unsupported TLD, invalid registration request); raw response and private registrant information are not saved or displayed.
- Registrar contact serialization/first-and-last name validation now runs **before creating a crypto invoice**. This catches some predictable 400 errors before payment.
- An exact-name Dynadot search now separates real *domain availability* from whether **HostNova is currently able to sell it**. If the seller checkout is paused or Dynadot account credit cannot be verified/cover the supplier cost, the **purchase selection is disabled**. This does not imply the domain is globally taken.
- When a paid registration receives Dynadot HTTP 400, **new** domain checkout is automatically paused in Neon. Existing provider callbacks, paid records and registration reconciliation keep working. The Admin Centre displays a reason and requires the owner to check the issue before reopening checkout.
- On upgrade, recently paid `needs_review` registration attempts get a one-time customer message and queued email. Historical Dynadot 400 failures trigger a one-time checkout pause (the old failed record won't keep re-pausing after the owner explicitly resolves and reopens checkout).
- A confirmed payment queues an in-app message and email making clear registration is pending. Confirmed registration queues a separate successful notice. Registration failures queue in-app and email notices advising the customer **not to pay again** and to contact support for fulfilment or a refund.
- Customer dashboard, Domain Centre and Admin Domains now surface paid-but-unregistered review cases more prominently. All notices are idempotent per order/event.
- Does not automatically retry uncertain registrations, transfer funds, issue refunds, or mark a domain active without Dynadot ownership confirmation.

## Deployment

Use `HostNova-v5.45-UPDATE-FROM-v5.44.3.zip` only if your GitHub repository runs v5.44.3. Extract its contents and upload those **files and directories**, not the ZIP itself, preserving their paths. The complete ZIP is for clean deployments or code review; do not overwrite a newer deployed version.

Render continues to use all existing environment settings, including `DOMAIN_PAYMENT_PROVIDER=oxapay`, `OXAPAY_MERCHANT_API_KEY`, Dynadot production credentials, Neon, Resend, and legacy NOWPayments settings. This version does **not** need new secrets. Existing database records are preserved; the new table is created automatically when the app initializes.

The `domain_checkout_enabled` setting is deliberately set to `false` after a qualifying registrar rejection. This safety action may occur when the background order sweep first runs after deployment. The administrator must explicitly re-enable payment after diagnosing the registrar issue.

## Limits of validation

A read-only availability/price/balance check cannot **reserve** the domain or guarantee registration: a registry can reject a later order because of pricing, contact policies, account restrictions, domain availability changes or registry downtime. Test the actual registration path in the Dynadot sandbox and verify on a real successful paid purchase before claiming end-to-end live completion.

Tests: `npm test` (256 passing locally as built, no live credentials/network payments used).
