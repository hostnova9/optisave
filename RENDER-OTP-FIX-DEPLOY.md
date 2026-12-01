# HostNova v5.5 — verify email before dashboard

## What was wrong
The v5.4 application explicitly allowed signed-in but unverified customers to enter their dashboard. The OTP form existed at `/#/verify-email`, but login routing did not require it. Adding Resend credentials alone cannot fix this client-side logic.

## Corrected flow
- Customer registration: register → verification form → code sent (when Resend is configured) → verify → customer dashboard.
- Existing unverified customer login: sign in → verification form → OTP send attempt → verify → dashboard.
- Already verified customer login: sign in → dashboard.
- Owner admin: same shared sign-in form → separate `/admin` page (unchanged).
- Resend unavailable: unverified customer remains on the verification page; do not mark verified or allow the dashboard.
- Customer may correct an incorrectly typed email from Verify Email, then request a code.
- Domain purchasing remains gated server-side on a verified email, regardless of UI.

## Update the EXISTING Render deployment (no new service or database)
1. In your GitHub `hostnova9/hostnova` repository, replace `public/app.js` with the updated `public/app.js` from this archive. If using GitHub's web UI: open the file, click edit, paste the full updated content, and commit to `main`. Alternatively upload the v5.5 project to the existing private repository after checking for secrets.
2. On Render, confirm **Auto-Deploy** is enabled or choose **Manual Deploy → Deploy latest commit** for the EXISTING web service. Keep existing environment variables; do not upload `.env`.
3. Test with a customer account that has `email_verified_at = null`: log in and make sure the Verify Email form (including the six-digit code field) appears, then check that the email arrives from Resend.
4. After verification, confirm access to the customer dashboard. Also test a customer who was already verified, and the owner admin login.
5. Keep domain live checkout disabled until a payment-and-registration test succeeds.

## Notes
Email verification is normally done once per email address, not on every login. This release is an onboarding verification gate, **not** two-factor authentication on every sign-in. The browser cannot inspect or display the OTP without receiving the email. Automated tests check routing logic; live delivery must still be checked with Resend/Render logs.
