# HostNova v5.18 — payment-first domain orders (Option B)

## What you chose

Customers pay NOWPayments before HostNova pays Dynadot. Domain orders remain **Paid — Registration pending** until the registrar accepts and ownership is verified. You do **not** need to buy the domain before the customer pays. **The domain remains unreserved while you wait**, and registration can fail if another person buys it or the supplier price changes. Have a refund or equivalent alternative-domain procedure.

## Technical constraint: not a payment splitter

NOWPayments can confirm payment and offers custody/mass payouts, but that **does not mean** it can automatically fund Dynadot's account for each registrar API order. Dynadot's registration API requires sufficient registrar account balance; their consumer checkout can accept crypto but issues its **own** payment instructions. A fixed public Dynadot wallet to receive part of every NOWPayments checkout has not been verified. The present integration **does not perform** automatic transfers to Dynadot or to the owner's wallet.

The Admin Centre now shows: confirmed *Paid* orders awaiting registration; Dynadot wholesale **payable** for those orders; estimated markup **before fees** (these are accounting numbers, not actual wallets).

## Fulfilment

1. Customer buys domain and pays their NOWPayments invoice. A signed callback or server polling confirms exact payment ID, order ID, address, coin/network and full paid amount.
2. Order becomes **Paid — Registration pending**. NO registrar charge occurs automatically on payment confirmation. This avoids failures from lack of credit and premature claims of activation.
3. Transfer enough of the proceeds to your Dynadot account using one of Dynadot's supported checkout/prepay methods. Do not send coins to random or old addresses.
4. Open HostNova Admin Centre → Domains. Identify the paid order and wholesale amount. Check the domain is still available and not already in your registrar account.
5. Click **Register after funding**; confirm the two checkboxes. The backend allows exactly one registration attempt for a fully paid order. It rechecks price and availability and verifies ownership after registration.
6. Only after verified ownership does the domain become **Registered / Active**. Errors and uncertain registrar outcomes go to **Needs Review**. **Never retry payment or registrar registration blindly.**

## Operational caveats

- Payment confirmation cannot guarantee the domain stays available. Be transparent with customers; provide prompt refunds or agreed alternatives if registration fails.
- If customer pays $12.50 and Dynadot needs $10, $2.50 is only **gross markup** before NOWPayments fees, network fees, FX costs, taxes, and refunds. It is not automatically paid out.
- Keep `ENABLE_DOMAIN_ORDERS=true` + `ENABLE_DOMAIN_LIVE_REGISTRATION=true` OFF until API keys, authorized IPs, real settlement and actual registrar charging are verified. `ENABLE_DOMAIN_LIVE_REGISTRATION` is still required before the admin's one-time Register action can charge Dynadot.
- Password+email OTP every new login and 20-minute rolling *inactivity* timeout remain as in v5.15; cPanel payment and delivery unchanged.
- If you later obtain documented provider APIs that generate Dynadot account-specific payable invoices, we can integrate automated custody payouts with explicit payout credentials, whitelisting and 2FA. Do not assume support exists without written confirmation and test transactions.

## Test locally

`node --test` runs unit/static tests without real payments; a sandbox registrar and NOWPayments transaction must still be tested. Do not use live customer money to discover whether supplier funding is available.
