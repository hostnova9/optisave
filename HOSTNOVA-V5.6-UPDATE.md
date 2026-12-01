# HostNova v5.6 — Password recovery dialog + deployment hygiene

This is a continuation of the project's **actual internal v5.5 source**, although the uploaded folder/ZIP was labeled v4.4.

## Improvements

- The Forgot Password page now requests the email **once**. After Send code, an accessible browser dialog requests the emailed six-digit code, new password, and password confirmation. Users with an existing code may select **Enter code** directly.
- The dialog checks the two password fields match before calling the existing secure `/api/auth/reset-password` endpoint. The server continues to validate expiry, attempt limits, authorization and reset-code HMAC; all existing sessions are revoked on success.
- All existing domain purchase, manual cPanel crypto payment, admin and email templates remain unchanged. No database migration.

## Deploy safely

1. Back up your existing working project and Render environment variables. Deploy this source **without uploading `.env` or `node_modules`** to GitHub. No real secrets are present in this package.
2. In Render Environment check `APP_URL=https://hostnova.world`, `NODE_ENV=production`, `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM` on a verified Resend domain, a private `EMAIL_OTP_SIGNING_KEY` (32+ characters), and `EMAIL_OTP_ENABLED=true`.
3. Redeploy on Render and test new registration, verification after login, logout/login, and Forgot Password with your own inbox. Email delivery and database migrations could not be tested from this offline development environment.
4. Keep domain payment and live-registration flags OFF until fully supervised payment and registrar tests have succeeded.

**Security warning:** The source ZIP provided for this update contained a populated `.env` with secrets. This release intentionally excludes it. If that file was ever shared publicly or committed to GitHub, rotate affected API keys, database credentials, OTP signing key, and admin password credentials. The `.gitignore` already excludes `.env`, but ZIP attachments can still include it.
