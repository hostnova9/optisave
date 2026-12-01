# HostNova v5.13 — Direct cPanel payments and manual delivery

## What is implemented

- Two editable monthly cPanel plans: Bulletproof cPanel ($30) and Bulletproof cPanel + Extra IP ($45).
- Customer creates a USD-denominated invoice choosing one enabled wallet network.
- Customer can report a **real blockchain transaction ID** to the invoice. Reporting is not confirmation. If the proof is wrong, the admin can return it for correction while retaining the rejected ID in an audit table.
- Admin sees the invoice, selected chain, destination address, customer-reported transaction ID and amount. Admin independently verifies the chain, amount and confirmations before marking a payment confirmed.
- Successful manual confirmation moves the order to **Pending activation**. The administrator provisions the cPanel account personally, then delivers the HTTPS login URL, username and encrypted one-time password.
- Customer can reveal the temporary password only once. The one-time copy is erased from the DB after successful reveal.
- No cPanel NOWPayments integration: `check-payment` only reports the admin-confirmed database status; no third-party provider verification is falsely claimed. NOWPayments continues for domain payments.
- Existing HostNova v5.12 registration (3 steps), every-login email OTP, and 2-minute inactivity logout unchanged.

## Activate on Render only after real wallet is ready

1. Deploy new code to your existing Render service and existing Neon database; never upload `.env`, `node_modules`, or a backup containing secrets.
2. In Render **Environment**, set `MANUAL_CPANEL_SECRET_KEY` to a new 32-byte base64 string generated offline (`node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`). **Keep this key stable** after beginning delivery or unclaimed temporary passwords become unreadable.
3. Set `ENABLE_DIRECT_CPANEL_PAYMENTS=true` only when ready to expose real wallet addresses. This enables the master capability but does not by itself open checkout.
4. In **/admin → cPanel & payments**, save and enable at least one **receiving** wallet address for a supported network. Triple-check the network and destination; do not enter a private key or seed phrase.
5. In **/admin → cPanel & payments**, turn on **Accept new direct cPanel payments** and save. That explicit admin switch is the second required gate.
6. Log in with a separate verified **test customer**: customer registration is 3 steps + email confirmation; each future login is password then fresh OTP. Make a $30 invoice; verify plan, invoice ID, wallet and address. Payment can be tested to invoice-creation stage with **no crypto transfer**.
7. To test real settlement, send only an amount you intentionally accept as a real payment, capture the transaction hash, report it in the customer panel, verify it independently using an explorer, and confirm as admin. **Never mark an unpaid test order paid.**
8. After confirmed payment, provision the cPanel account on your infrastructure, then admin → order → **Activate service & deliver access**; customer sees URL + username + one-time password.

## Important limitations

- Automatic on-chain verification, price locking/conversion to an exact coin quantity, scheduled renewal invoices, email delivery notifications, automated cPanel provisioning, and extra IP assignment are **not** part of this implementation. The owner must handle these manually.
- The displayed USD amount is the invoice price, **not** an exact cryptocurrency amount. Agree on the correct coin-equivalent with the customer and independently verify the amount received.
- Do not promise immunity from lawful takedowns or abuse rules; hosting plans remain subject to applicable law and terms.
- Activating live checkout requires your private Render environment and your own receiving wallet, which cannot be changed by this ZIP alone.
