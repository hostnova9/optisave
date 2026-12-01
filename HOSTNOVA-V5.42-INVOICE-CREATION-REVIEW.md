# HostNova v5.42 — Unconfirmed NOWPayments payment creation

## Diagnostic for the October 30, 2026 screenshot
The internal order was $3.13, `creation_uncertain` / `needs_review`, with **NO provider payment ID**. HostNova attempted a NOWPayments payment-creation API request but did not receive/validate a complete result. This does not establish a crypto minimum rejection, and the internal HND reference is NOT a payable invoice.

## How to recover that checkout safely
1. Deploy v5.42 and open Admin Centre → Domains, then find `rmccontrolrmm.world`.
2. Log into **your own NOWPayments merchant dashboard** (not HostNova). Search payments / transaction history around **2026-10-30 09:00:09 UTC**, using the **exact HND reference** shown on the receipt and the $3.13 BTC payment details. The provider may have created a payment despite the missing response. If unsure, contact NOWPayments merchant support with the reference and timestamp. Do not share API secrets.
3. If an invoice or transaction exists, do NOT release this order. Investigate its status with NOWPayments and protect any late incoming funds.
4. If your direct merchant-account check confirms no invoice/payment exists, after 30 minutes the new **Review missing NOWPayments invoice** button appears. Type the entire reference, provide a factual review note (25+ chars), and confirm. HostNova then marks the attempt `failed/admin_review_no_provider_record`, retains an audit entry, releases the domain reservation, and allows a new checkout.
5. A later *signed* provider callback for that released reference causes a `late_payment_review` alert, not automatic domain registration.
6. Retry the $3.13 checkout using a supported coin, checking minimum amounts only after the blocked attempt is released.

## Important limitations
- This action is manual attestation, NOT automatic proof that NOWPayments has no record. Do not use it without checking the merchant dashboard. It does not cancel an external NOWPayments invoice or crypto transfer.
- No API keys or passwords are needed in this interface. No manual edit/delete of Neon records is required.
- We have run local automated tests only; no live NOWPayments settlement or Dynadot registration has been verified.
