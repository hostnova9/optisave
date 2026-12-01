# HostNova v5.14 — cPanel payment popup, QR and delivery statuses

This update continues the existing **v5.13** HostNova application. Customer authentication is unchanged: exactly three registration steps, email OTP confirmation, password plus fresh email OTP on each new login, and logout after two minutes of inactivity.

## Checkout and service delivery

1. Customer chooses either **Bulletproof cPanel ($30/month)** or **Bulletproof cPanel + Extra IP ($45/month)** (admin-adjustable), enters their preferred domain, chooses an enabled cryptocurrency network, and clicks **Submit & generate invoice**.
2. HostNova creates a unique USD invoice and **immediately opens a mobile-friendly payment popup** displaying the invoice reference, selected network, price, **actual admin-configured public receiving address**, copy-address control, and **scannable QR code**. The QR embeds **the address only**, not an amount or verified payment request.
3. After **actually paying**, the customer enters the real blockchain transaction ID/hash, checks the confirmation box and clicks **Done — I have paid**.
4. HostNova records **Transaction submitted successfully · Pending payment review**. This confirms receipt of a customer-provided transaction reference, **not** that the blockchain payment succeeded.
5. The administrator independently verifies the network, recipient address, amount, transaction confirmation and uniqueness on a blockchain explorer. The admin then marks the order **Pending activation**. Incorrect reports can be returned for correction with an audit record.
6. The administrator personally provisions the cPanel account, enters the HTTPS cPanel login URL, username and strong temporary password and clicks **Activate service & deliver access**. Only then does the customer see **Active**, with a one-time temporary-password reveal.

### Security notes

- The QR SVG is built on **HostNova's own server** and served to **the authenticated order owner**; no third-party QR website is sent wallet details.
- HostNova **does not automatically detect blockchain payments** or automatically create cPanel accounts.
- USD invoice prices are not exact coin-denominated quotes; a customer must confirm the correct crypto quantity before transfer. Displayed wallet address and QR must be checked carefully, particularly on TRC20 vs ERC20.
- Clicking **Done** without a real payment is prevented by requiring a transaction hash and an explicit checkbox. Staff still verify independently before crediting payment.
- The cPanel feature remains separate from NOWPayments, which is reserved for domain purchases.
- A third-party QR generator is not used. The bundled QR generator is based on Kazuhiko Arase's MIT-licensed QRCode for JavaScript. See `lib/vendor/QRCode/LICENSE-MIT.txt`.

## Activating checkout after deployment

The screenshot reading **cPanel Direct Invoice Enabled: Needs Setup** and **checkout is currently paused** means live payments are still disabled. To make new payable invoices available:

1. In Render, set `ENABLE_DIRECT_CPANEL_PAYMENTS=true`.
2. On Render, **preserve** your valid existing `MANUAL_CPANEL_SECRET_KEY` (must decode to 32 bytes). Do not share or replace a working key.
3. Open `/admin` → **cPanel & payments**, save at least one **public receiving address**, enable that address, then enable **Accept new direct cPanel payments** and save.
4. Open HostNova from a separate verified customer account and verify the invoice **without sending funds**. Check the plan, USD invoice, address, network, popup and QR.
5. When ready for a live settlement test, use a real transaction that you independently verify. Never mark a payment confirmed for a test that was not paid.

**Important:** Updating code alone does not turn the admin payment switch on. If the backend detects checkout is paused, new invoice generation is disabled rather than creating unusable payment orders.
