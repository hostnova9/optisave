# HostNova v5.11: Standard registration and login (OptiSave/OptiTrade approach)

## Registration
- New customer enters full name, email, password and confirmation.
- HostNova sends a **six-digit verification code** to validate the email on registration.
- Once verified, the customer reaches the customer dashboard.
- Email OTP is not a replacement for a password during ordinary login.

## Returning login
- If signed out or the session is expired, sign in with **email + password**.
- Successfully verified returning accounts go directly to the dashboard. No login OTP.
- If a valid seven-day cookie remains, the browser remembers the account.
- Owner administration uses the same password sign-in, but routes to the separate `/admin` panel.

## Inactivity protection
- After **20 minutes without real browser activity**, a remembered account locks.
- Unlock with **either** the account password **or** an emailed six-digit code. Password unlock never requires a second OTP.
- Active usage renews the window without disrupting the user. Only front-end user interaction triggers the heartbeat; background payment/billing polling does not.
- Signing out revokes the session and requires full sign-in again.

## Deployment
- Extract the complete zip; upload the root project files to GitHub (not the enclosing folder).
- Do not upload `.env`, credentials, node_modules, or the local database.
- Commit and deploy the latest GitHub commit in Render.
- Test new registration, returning login, idle lock, password unlock, OTP unlock, owner/admin routing and logout.

## Live test status
- Local automated tests pass after build. Live Render, PostgreSQL migrations and Resend delivery require a deployment check.
