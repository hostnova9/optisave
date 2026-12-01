# HostNova — Branded transactional emails (v5.4)

This update changes the **email designs only**. It does not change the email OTP, password reset, customer authentication, payment, or registrar logic.

## Included

- Branded verification-code email with HostNova logo, six-digit code, 10-minute expiry and account-security notice.
- Matching password-reset email, with its own title and copy.
- Plain-text fallback for email clients that don't render HTML.
- Resend CID inline PNG logo (does not rely on a public website being online).
- Shared email template in `lib/email-template.js` for future transactional notifications.
- Sample offline design file: `HOSTNOVA-EMAIL-DESIGN-PREVIEW.html` (uses demonstration code `123456` only).

## How to install on Windows

1. Unzip the **complete project** into a new folder; do not replace only `lib/email-otp.js` in an old version.
2. Carry forward your privately stored `.env` from the running HostNova project. Keep it out of GitHub and any shared ZIP. Do not change the OTP signing key when users may have active codes.
3. Retain your existing, verified sending-domain configuration, including `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_OTP_SIGNING_KEY`; confirm `EMAIL_OTP_ENABLED=true` only after verifying them.
4. Restart the application via `OPEN-HOSTNOVA-ON-WINDOWS.bat`.
5. Sign in to an **unverified test customer** and request a new verification email. Existing emails cannot be restyled retroactively. Confirm both the logo and text are legible in the recipient email client and the code still verifies.
6. Optionally test the customer password-reset email from the sign-in screen.

## Change logo later

The bundled logo is `public/assets/hostnova-email-logo.png`. Replace this PNG with your final professionally supplied HostNova logo (transparent PNG, approximately 850 × 190 px, no embedded secrets), keeping the same filename. Restart the Node application; the new logo is read when sending.

Some clients block inline images; the email retains meaningful text and the code in both its HTML and plain-text versions.

Resend API sends the local logo embedded using the Content-ID `hostnova-email-logo`. This is an attachment sent **inline** with `content_id`, not an external image URL. The preview is a local illustrative sample and is not sent to anyone.

## Deployment sequence (not completed by this email update)

- Verify a real OTP on a fresh customer account and verify customer dashboard access is role-gated.
- Deploy the Node/Express server over HTTPS to `hostnova.world`; update public web DNS only when host is live.
- Confirm NOWPayments signature validation, webhook delivery and independent paid-amount reconciliation; it must only apply to domain purchases.
- Confirm Dynadot purchase API, registrar balance, domain ownership and renewal visibility using one supervised transaction.
- Confirm cPanel monthly invoice and direct-wallet payment are separate; admin fulfills after independently confirmed payment.
- Test refund, expired payment, underpayment, duplicate callbacks, failed registration and customer notifications before opening public checkout.

Live charges and real registrations have **not** been tested by this ZIP.
