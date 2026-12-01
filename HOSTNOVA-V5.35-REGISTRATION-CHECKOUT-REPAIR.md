# HostNova v5.35 — Account registration repair and domain-checkout status consistency

This release builds on the **complete HostNova v5.34** site. It does not require new API keys, a new database or a reset of existing accounts.

## Registration reliability

- Customer registration now creates the **customer account and its first OTP-pending browser session in one database transaction**. If the session insert fails, the account insert is rolled back instead of leaving a half-created account that then says the email already exists.
- The browser checks all three registration stages before submitting, including previously hidden fields, and identifies the problematic step. Registration errors are displayed **inside the form without erasing the values**.
- Registration and password-login attempts no longer share the same IP rate-limit bucket (registration has its own 12 attempts / 15 minutes limit).
- The server returns specific, safe validation errors rather than only a generic message, and properly indicates when signup storage or email verification is unavailable.
- After account creation, HostNova shows the email verification screen. If Resend cannot accept the initial email, the customer gets a **clear recovery message** with a "Send / resend" button. An account must still verify email before using protected services.
- Passwords remain 12–128 characters; login OTP is still required for every fresh login; idle sessions still expire after **one hour of inactivity**.

## Domain-checkout status

- Upon successfully saving **Accept New Domain Payments**, the admin UI updates its label immediately; an unrelated finance/readiness refresh failure no longer overwrites a successful save with a false red error.
- On key API calls, checkout status is refreshed from Neon to keep it consistent across Render workers. The admin readiness indicator reflects the **saved database switch**, not only the current worker's memory.
- Known missing-preflight or balance-check issues show a specific, safe error. Dynadot and NOWPayments charge/provision rules have **not** been relaxed.
- Neither the patch nor the admin readiness check triggers a registrar purchase or a cryptocurrency transfer.

## Deploy

1. Upload the contents of `HostNova-v5.35-CHANGED-FILES-FROM-v5.34.zip` over matching paths in `hostnova9/hostnova` (branch `main`), **or** upload the full v5.35 ZIP.
2. Commit changes and wait for a successful Render **Live** deployment. Do not start a second deployment for the same commit.
3. Make sure the browser displays the newest app. If necessary reload with cache disabled/refresh. v5.35 bumps script and CSS cache query parameters.
4. Test a new customer signup on the public HostNova page using a **new email and unique username**, completing the three stages with a password containing at least 12 characters. Verify the code, then log in again and confirm the fresh OTP works.
5. Test the Admin Centre's **Domains → Accept new domain payments → Save accepted coins & checkout status**. The indicator should show *CHECKOUT ENABLED* when the checkbox was checked **and the PATCH request succeeded**.

## Existing customers and payment safety

- **Do not remove customer records or reset Neon.** If someone tried registering and their email now says "already registered", they should **Sign in** and finish **Verify email**, not create a second account.
- Domain checkout becoming enabled accepts **real cryptocurrency orders**. With `ENABLE_DOMAIN_LIVE_REGISTRATION=true`, eligible verified payments can trigger **real Dynadot charges**. Keep public purchasing paused except during your controlled test, and ensure the quoted wholesale amount is below the actual Dynadot account balance.
- The earlier `.site` $2.50 price is a point-in-time quote; recheck the **exact name** before buying. NOWPayments minimum-payable amounts and network fees still apply.
- This update has automated tests, but **live registration, Resend delivery, Neon writes and NOWPayments settlement have not been verified** by the developer in your production account.

## If registration still fails

In Render, open **HostNova → Logs** and look for the request time. Send the HTTP status or message shown on the customer registration form and the relevant log lines. **Do not send customer passwords, OTPs, Render environment values or API keys.** The app will deliberately hide any unexpected internal error detail from the public browser.
