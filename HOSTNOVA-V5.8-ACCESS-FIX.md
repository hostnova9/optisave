# HostNova v5.8 — Login and 20-minute security-code refresh

## Why clicking Sign in went straight to the dashboard
The website recognizes an existing 7-day signed-in session cookie. It is not a new email-only login. The older v5.7 build never asked for renewed OTP after 20 minutes.

## New v5.8 behavior
- Brand-new browser, after explicit sign-out, or after seven days: enter email and password.
- Newly registered and unverified account: enter the first email verification code before entering the dashboard.
- Authenticated browser: browse dashboard without another password for 20 minutes.
- When the 20-minute window expires, protected API calls are blocked, dashboard content is hidden, and a security-code page asks for an emailed six-digit code.
- Click **Send / resend code**, check your registered email, then enter it. The code expires in 10 minutes, can be resent after 60 seconds, and permits at most five guesses per code.
- A successful code restarts the 20-minute access window. Existing 7-day remembered sign-in stays in place.
- Signing out revokes the remembered session; a new sign-in requires password again.
- Users cannot change the account email during OTP renewal. Reset password is separate.

## Installation / testing
1. Extract the ZIP. Upload its **contents** to the existing repository root containing `server.js` and `package.json`. Commit. Never upload `.env`, `node_modules`, secrets, or database exports.
2. In GitHub `package.json`, confirm version **5.8.0**; verify the linked Render service deployed that commit. Do not delete your Neon database.
3. In a Chrome Incognito browser visit https://hostnova.world/#/login. It must show email and password. Use a test customer.
4. After login, enter dashboard. For testing, ideally use a separate test account and allow 20 minutes (no need to alter production session timestamps).
5. After 20 minutes, the app should show **Verify to continue** and block account/private API calls until a six-digit renewal code succeeds.
6. Email is sent only when **Send / resend code** is clicked, to avoid unwanted repeated email deliveries after reopening a tab.
7. Test sign-out, then sign-in: password is required again.

## Important operational note
The schema migration adds `sessions.verified_until` and `session_reauth_codes` automatically at backend startup. Existing remembered sessions will be locked if their original 20-minute access window has already elapsed. Password login or the reauth code restores access. The code assumes DATABASE_URL, RESEND_API_KEY, EMAIL_FROM, and a 32+ character EMAIL_OTP_SIGNING_KEY are configured on Render.

## Security and coverage
The server, not just JavaScript, protects authenticated API endpoints. Existing tests and new static regression tests pass locally; **live Render, Resend delivery, and real PostgreSQL migration behavior must be verified after deployment**. Do not upload this test build to a real-money launch without completing those checks.
