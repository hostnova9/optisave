# HostNova v5.33 — Single-code login and session experience

Built from the COMPLETE v5.32 project. This update addresses the observed repeated sign-in, duplicate emailed codes, unexpected session-expired alerts and stacked red notifications for **customers and the existing administrator portal**.

## What changed

- **One active pending login per browser/user:** After a valid password, a repeated login while the same email challenge is still pending reuses the existing browser cookie and OTP challenge. It does not create another pending session or send an additional email.
- **Concurrent request protection preserved:** Database advisory-lock + account-scoped digest continue to prevent separate simultaneous password requests from sending multiple OTP messages within the burst window.
- **One form submission at a time:** A single shared sign-in/OTP form lock stops overlapping submits even when the page is rerendered.
- **Clear, calm verification screen:** One OTP entry screen instead of confusing “sign in first” prompts. The resend button shows a live countdown; the 60-second cooldown is enforced on both sides.
- **Session-restoration aware:** Refreshing `/admin` or the website while entering a valid code returns to the same OTP step instead of asking for the password again. The cooldown is restored from the server.
- **No stale logout race:** Errors from requests belonging to an *older* login cannot sign out a new password/OTP session. Expiry redirects do not send an asynchronous logout that could revoke the newly issued session cookie.
- **No redundant fetch on login:** After OTP confirmation, navigation triggers one page load, not two simultaneous dashboard fetches.
- **Less noisy errors:** Duplicate red error banners are consolidated; stale `SESSION_EXPIRED`, `AUTH_REQUIRED`, and `LOGIN_OTP_REQUIRED` responses are not shown as unrelated page errors. A genuinely expired OTP session returns to sign-in with a clear explanation.
- **Security unchanged:** A genuine fresh login requires a password plus a six-digit emailed code; inactivity timeout remains **60 minutes**; explicit Sign Out revokes the session immediately. Existing account permissions remain unchanged.

## Deploy

1. The **one-project ZIP** includes all files and improvements through v5.32 plus this change. Extract before uploading. Keep the directory structure. Do **not** upload `.env` files or `node_modules`.
2. If your repository already contains the complete v5.32 release, the **changed-files ZIP** is sufficient.
3. Commit to the GitHub `main` branch and check Render → HostNova → Deploys. Use Manual Deploy → Deploy latest commit only if automatic deployment is off.
4. Once Live, open `https://hostnova.world/admin` and complete one password + email-code login. Test customer login as well. Refresh the verification page during an OTP challenge to confirm it resumes instead of sending another code.
5. During an OTP challenge, pressing Sign in again should reuse the existing code, and Resend should stay disabled for 60 seconds. Test logout and inactive-session expiry separately.

No extra environment variables or database deletion are needed. This change uses the existing Neon session tables and Resend API configuration.

## Test status

- JavaScript syntax checks: passed.
- Node test suite: **182 passing** (176 previous plus six regression tests).
- Live login and real email delivery must be verified after deployment. This local environment has no production Neon / Resend credentials, so an actual external delivery test was not performed.
