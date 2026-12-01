# HostNova v5.42.1 — Admin cPanel lifetime payment total

## What you will see
At **Admin Centre → cPanel & payments**, the cPanel orders heading now contains two always-visible summary tiles:

- **All-time cPanel payments accepted** — total USD value of all confirmed direct-wallet cPanel payments.
- **Confirmed payments** — number of paid cPanel invoices.

Both totals come from a PostgreSQL aggregate spanning all records. They are NOT calculated from the 150 most recent orders displayed below.

## Counting policy
Each verified direct-wallet invoice is counted **once** when an administrator has confirmed the blockchain payment and the database row has `paid_at`, `invoice_state='paid'`, and status `pending` or `active`.
Unpaid invoices, payment proof claims, and awaiting-verification orders contribute zero. The amount is *gross USD invoiced revenue*, not net profit or the available wallet balance; no adjustment for fees/refunds is possible without separate accounting records. Historical legacy hosting payments outside `manual_cpanel_orders` are intentionally excluded.

## Deployment caution
This package was prepared from the latest complete source available here, **HostNova v5.42.0**. If you already deployed **v5.43** or a later revision, **do not upload the complete package over it**: you could roll back unrelated payment/cart fixes. Provide the latest deployed source ZIP so the small cPanel summary change can be merged without losing newer features.

For an unchanged v5.42 deployment, the **UPDATE-FROM-v5.42** ZIP contains the modified files. Upload the paths unchanged to GitHub and redeploy Render. Data remains in Neon; no SQL migration is required.

## Tests
`node --test` — 240 automated source/unit tests passed locally; production database and payments not directly tested.
