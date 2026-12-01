# HostNova v5.12 — requested authentication (replaces v5.11)

## Registration — exactly three steps
1. Full name, username, email, phone number.
2. Country and address.
3. Password and confirm password (NO PIN), then email confirmation code.

After successful email verification, the customer is signed in and redirected straight to their dashboard.

## Every returning login
Enter email/username and password, then enter a NEW emailed six-digit OTP for that specific login. This requirement applies to the **same browser**, even immediately after logout; no remembered-login bypass. OTP required for the owner admin too. The server does not permit accessing private APIs before completing OTP.

## Two-minute idle logout
After 120 seconds with no user activity, the browser signs out and returns to login. Session inactivity is enforced server-side as well, so closing the browser or putting the tab to sleep does not preserve access. Subsequent login ALWAYS requires credentials and a new OTP. No 20-minute unlock or periodic reauthentication options.

## Deployment notes
Upload this ZIP's contents at the GitHub repository root and deploy the resulting commit on Render. **Do not upload `.env`, delete Neon data, or recreate the service**. The application safely adds `users.username`, `users.phone`, `users.country`, `users.address`, `sessions.login_verified`, and `sessions.last_activity_at` columns on startup. Existing users may sign in using their existing EMAIL and password (old records do not have usernames). Old sessions will be OTP-pending after the update, not trusted automatically.

Check the existing Render `EMAIL_OTP_ENABLED=true`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_OTP_SIGNING_KEY` settings. Never reveal private API keys or passwords in screenshots.

## Test plan
1. Create account using all three registration steps → receive email OTP → verify → dashboard.
2. Sign out → use SAME browser → email/username plus password → fresh OTP → dashboard.
3. Sign out and sign in again immediately → a NEW OTP must be sent; cannot open dashboard without it.
4. Stay active more than two minutes → account stays logged in.
5. Stay idle for two minutes → redirect to login; refresh/login still needs new OTP.
6. Owner email/password → fresh OTP → Admin Centre (existing owner environment hash remains unchanged).
7. Confirm domain checkout, cPanel pricing, admin banners and payment settings are intact.

NOTE: Live Resend delivery and real database migration must be verified on Render. Automated tests are not a substitute for those checks.
