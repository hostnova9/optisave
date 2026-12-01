# HostNova v5.3 — Registration & mistaken-email fix

## What was causing the loop
HostNova v5.2 automatically forced an existing, signed-in but unverified account to the Verify Email page on almost every private route. This made it appear that Register / Login could not work. In the reported screenshot the browser was already signed in to the account displaying the incorrect email address. That account was already registered in Neon.

## What is fixed
- A signed-in customer can access their own dashboard while still unverified; domain purchases remain blocked by server-side verification.
- Verify Email now has **I entered the wrong email address — correct it**. Enter the correct address and current account password, then request a NEW six-digit code. Existing OTPs are invalidated by the backend.
- Verify Email also has **Sign out and create another account**, which signs out and opens the public registration form.
- When a signed-in user clicks Register / Login, HostNova shows an explicit account-switch page instead of silently redirecting to Verify Email or dashboard.
- After successful new registration, HostNova attempts to send a real six-digit verification code using Resend if EMAIL_OTP_ENABLED=true and email sending is configured. If delivery fails, the registration is still saved and the user can retry sending after fixing delivery.
- Auth and Verify Email pages do not show the floating cart.

## Running on Windows
1. Stop the old server running on port 3000.
2. Extract the entire new ZIP into a fresh folder.
3. Put your existing PRIVATE `.env` into the folder (do not send it, and never upload it to GitHub). Preserve owner password hash and cPanel encryption key.
4. Start `OPEN-HOSTNOVA-ON-WINDOWS.bat`.
5. Open http://localhost:3000/#/verify-email if the wrong-address account is signed in. Expand **I entered the wrong email address** and enter your correct email + HostNova account password.
6. Click **Send / resend a six-digit code**. Check your real inbox and then verify.
7. To create an entirely NEW account, click **Sign out and create another account** instead; register with the correct email.
8. To test as a fresh visitor, use a new private/incognito browser window and open http://localhost:3000/#/register.

## Resend settings
Your Resend sending domain must be verified, and `.env` must include RESEND_API_KEY, EMAIL_FROM, EMAIL_OTP_SIGNING_KEY (a strong private random string), and EMAIL_OTP_ENABLED=true. If any are missing, registration still works, but domain purchases remain blocked pending email verification.

## Important
- This update does NOT delete or migrate your customer records. It uses your existing Neon database.
- Existing email/password combinations remain valid.
- All domains and financial integrations are preserved as they were in v5.2. No real domain purchase has been tested by this patch.
- Backend access still requires a valid session; verifying an email does not automatically grant admin privileges.
