# HostNova: restore administrator access and prepare domain sales

## First: Get into the Admin Centre
1. Close the old Node server running on port 3000.
2. Extract v4.7 separately, set `.env` from `.env.example` and use the rotated Neon `DATABASE_URL`. Retain the exact `MANUAL_CPANEL_SECRET_KEY` if any old cPanel passwords were encrypted with it.
3. Run `CHECK-HOSTNOVA-ADMIN.bat` and enter your *existing HostNova login email*. This safely checks whether it exists and has the `admin` role. No password is printed.
4. If the role says NO, run `SETUP-HOSTNOVA-ADMIN.bat`, enter the SAME email and the correct existing HostNova login password. New admin accounts require a strong password. A Telegram token does not confer admin rights.
5. Start `OPEN-HOSTNOVA-ON-WINDOWS.bat`, sign out, then sign in again. Open `http://localhost:3000/#/admin`. Use `/#/adminwallet` for finances.
6. If login is refused, check `/health` and the Node terminal; it may be a wrong account password, different Neon database, or the admin-role step was not completed. Do not reset/delete the database.

## The 10%: what is paid and where?
The 25% is **your markup**, included in the customer's retail price. If Dynadot supplier cost is $10.00, HostNova sells at $12.50. NOWPayments charges the customer $12.50 equivalent in crypto and settles funds using your merchant payout-wallet settings. **Dynadot does not send you an extra $2.50**: it separately deducts $10.00 from your prefunded Dynadot balance when registering. Your estimated gross spread is $2.50 before NOWPayments fees, network fees, tax, refunds and other expenses. If you have only $10 at Dynadot you can register only a $10 domain; collecting $12.50 from customers does not automatically fund the registrar. Review fees and pricing minimums; a 25% markup can leave very little net profit.

## Bring domain purchases online — only after completing these
1. Keep `ENABLE_DOMAIN_ORDERS=false` and `ENABLE_DOMAIN_LIVE_REGISTRATION=false` during configuration/tests.
2. Complete the business/merchant review required by NOWPayments, set payout wallets, obtain API key and IPN secret; put them in private `.env`.
3. Set up `verify@hostnova.world` at a verified sending domain in Resend and obtain the Resend API key. Set `EMAIL_OTP_SIGNING_KEY` to a random 32+ character secret; set `EMAIL_OTP_ENABLED=true`; test actual delivery and sign-in email verification.
4. Publish the app at an HTTPS `APP_URL`, add `hostnova.world` in Render and Namecheap DNS. NOWPayments must reach your webhook at `/api/crypto/webhook` over public HTTPS. `localhost` does not work.
5. Test signed callbacks, invalid callbacks, payment never received, underpayments, overpayments, expired invoice, wrong chain/coin, duplicate webhook, payment provider reconciliation.
6. Verify Dynadot production API key, IP allowlist and account USD balance. Test registering a **low-cost domain that you are willing to own**; verify recipient contact belongs to the customer, registrar response, status reconciliation, renewal pricing and nameservers. Avoid accidental duplicate purchases.
7. Dynadot REST v2 currently warns it is a beta API. This project's domain registration function still uses Dynadot's legacy registration command for the final purchase and is **not certified for production use without supervised end-to-end tests and a verified provider migration path**.
8. `CHECK-HOSTNOVA-LAUNCH.bat` shows configuration status only. Do not enable the two domain-sale flags until the entire flow works and you are ready to fulfil/resolve failed registrations.
9. Check per-domain profit after fees; 25% is markup, not a guaranteed net margin. Consider a minimum gross-profit floor or per-TLD markups.

## Standalone HostNova cPanel hosting remains separate
The customer's cPanel invoice displays your admin-configured direct-crypto receiving address. You independently verify funds and deliver login information using the Admin Centre. NOWPayments is for **domain orders only**. Never allow unverified screenshots or transaction hashes alone to trigger activation. Avoid exposing operations to customers.

## Never publish secrets
Do not upload `.env`, database exports, production API secrets or encryption keys to GitHub. Rotate any previously exposed credentials and enable two-factor authentication on Neon, Dynadot and payment providers.
