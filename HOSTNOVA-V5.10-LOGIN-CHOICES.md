# HostNova v5.10 — password OR email-code unlock

## User experience

1. A verified customer or administrator signs in with email + password and immediately opens the dashboard (no *session renewal* OTP on first login). A brand-new unverified customer still needs one-time email activation.
2. The browser cookie remains valid up to seven days, but access to protected pages and APIs lasts for 20 minutes after a successful sign-in/unlock.
3. At expiration HostNova opens a compact security card offering **Use password** and **Email verification code**.
4. Correct password alone unlocks the same session for another 20 minutes. It neither sends a code nor signs the user out; the Resend service does not need to be available.
5. Alternatively, click **Email verification code**, then **Send / resend code** and submit the six-digit code. The code expires in 10 minutes.
6. Signing out or losing the seven-day cookie requires a normal email + password sign-in.

## Deployment

Upload the extracted folder contents to the existing GitHub repo and deploy in Render. Do not upload `.env` or private credentials. Confirm `package.json` and the HTML build markers read 5.10.0. No new Render environment variables or migrations are required. Existing cPanel payment and admin configurations remain in place.

## Live verification checklist

- In a new Incognito session login with email/password. A verified account enters the dashboard without an immediate session OTP.
- After 20 minutes, open a protected section. The security card offers **both** options.
- Choose **Use password**; submit the correct password. Confirm immediate dashboard return and no OTP.
- After the next 20 minutes, choose **Email verification code**, send and verify the OTP.
- Confirm an incorrect password fails. Confirm refresh during the active 20-minute period stays unlocked.
- Test `/admin` as owner; the same access-window behavior applies without compromising the `.env` owner password hash.

Note: Password-only renewal is more convenient but does not provide a second authentication factor. Consider a separate extra verification step for high-impact domain owner actions (domain transfers, DNS changes, credential changes), if required later.
