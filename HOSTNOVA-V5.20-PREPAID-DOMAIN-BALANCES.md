# HostNova v5.20 — Option A: prepaid Dynadot and provider balances

## Process
1. Owner adds account credit in Dynadot (Payments / add account credit), preferably USD. Credit need not be added separately for every customer.
2. Customer sees a fresh Dynadot quote and completes NOWPayments crypto invoice.
3. NOWPayments marks payment finished; HostNova independently reconciles the exact invoice, payment currency, address and full received amount.
4. Only with `ENABLE_DOMAIN_ORDERS=true`, `ENABLE_DOMAIN_LIVE_REGISTRATION=true`, Dynadot live mode/key/secret HostNova checks prepaid Dynadot account USD credit and attempts registration automatically when sufficient.
5. Registrar registration is treated as a one-shot charge, globally serialized with a PostgreSQL advisory lock. On success, HostNova verifies domain ownership before marking it Registered/Active.
6. If credit is insufficient or balance cannot be checked, customer payment remains Paid and activation Pending. The 90-second background order checker can pick up never-attempted orders when credit is available. If Dynadot may have processed a registration but confirmation fails, the order becomes Needs Review and must not be blindly retried.

## Admin monitoring
Admin Centre → **Domains** or **Finance** → **Provider balances** shows live available Dynadot USD account credit and NOWPayments merchant custody balances, if available. Refresh displays the latest readings and time. Set an alert threshold; the card will warn when Dynadot credit is below that amount. The card does not move, withdraw or transfer funds.

### NOWPayments caveat
GET /v1/balance reports provider custody funds (for accounts with balance access). When your merchant is configured to pay out automatically to external crypto wallets, those funds are NOT included. Empty/unavailable custody is not proof your sales were unpaid. Use your NOWPayments dashboard and external wallet records for settlement reconciliation.

### Legacy supplier balance API caveat
Dynadot provides read-only `get_account_balance` on their older JSON API3. Dynadot is migrating to REST v2. If the Dynadot API3 method is unavailable for your account, the card displays Unavailable instead of making up a balance, and automatic registration is held to avoid unverified charges. A future verified REST balance endpoint can replace it.

## Enabling production
In Render, preserve existing credentials and set `DYNADOT_MODE=live`, `ENABLE_DOMAIN_ORDERS=true`, `ENABLE_DOMAIN_LIVE_REGISTRATION=true` ONLY AFTER testing real Dynadot wallet credit, authentication, NOWPayments payment settlement and the registration endpoint. In HostNova Admin Centre → Domains, select allowed domain payment coins and enable checkout. The admin checkout switch enables new sales; the Render live-registration flag independently controls registrar charges on already-paid orders.

Start with one inexpensive real test domain. Test payment evidence, registration, and ownership. A live registration charges real money; no real payment or registration was performed during this local code update.

Never publish `.env`, API secrets or payment credentials. If a screenshot shows a secret, rotate it.
