# HostNova v5.15 — Active session and admin OTP stability

## Expected sign-in and registration behavior

- Registration remains **exactly 3 steps**, followed by the registration email OTP, then the dashboard.
- **Every new login** (even the same device) is credentials → fresh email OTP → dashboard/admin portal.
- Customers and administrators remain logged in as long as they use the website. A **rolling 20-minute idle period** signs out the session; inactivity does **not** send another OTP to unlock.
- If the phone is locked or the browser switches to another app/tab, that background time counts towards the 20 minutes. Return after 20 minutes requires a brand-new sign-in and OTP. Do not immediately log people out when they switch to a wallet or email app for a moment.
- While waiting for a login email OTP, the session has a separate 30-minute authentication-pending deadline. Each emailed OTP still expires after **10 minutes**; use resend if necessary.
- Opening `/admin` unauthenticated stays on `/admin#/login`, and confirming OTP stays on `/admin#/login-verify` until verified. Successful admin verification opens `/admin#/admin` without repeated redirects.

## Deployment / testing

1. Update the same GitHub repository; do not delete your Neon database or Render environment settings.
2. Verify `package.json` version `5.15.0` and wait for a successful Render deploy.
3. Open `https://hostnova.world/admin` in an incognito window. Login with owner credentials, complete OTP and confirm that the portal stays on the admin dashboard.
4. Use the site continuously for over 20 minutes: it must stay logged in.
5. Switch the phone away for 5 minutes and return: it should still be logged in. Leave it in the background for over 20 minutes: returning should require a new password login and **new OTP**.
6. Repeat customer login and logout with a second test account; check all hosting checkout and admin payment screens still load.

## Security note

Because a prior screenshot exposed a cPanel credential-encryption key, rotate it carefully. If any cPanel delivery passwords have already been encrypted, rotating it could prevent their recovery; migrate credentials before rotation and do not share keys in chat or screenshots.
