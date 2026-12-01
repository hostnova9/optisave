# HostNova v5.36 — Customer registration button / route fix

## What went wrong

The previous login page reused the same `#/register` link in the standalone
administration portal and the public customer website. The admin page only
allows its own login routes. Its client-side guard silently sent `register`
back to the admin login route. As a result, a customer clicking **Register**
from an administrator-style login page appeared to get no response.

## What changed

1. **Register** and **Create an account** on the login screen now use the full
   public website route, `/#/register`, rather than a local hash. This forces a
   clean browser navigation and works from both the customer and admin pages.
2. The other unauthenticated sign-up buttons on the public website also link to
   the same full public route.
3. Old bookmarked admin URLs `/admin#/register` automatically redirect guests
   to `/#/register` instead of silently returning to the login form.
4. The admin login now clearly explains that registration is for new
   **customers**, not for creating additional owner administrator accounts.
5. Versioned frontend assets updated so the old navigation script is not reused.

No customer-account database migration and no environment variable changes are
required. The three-step registration, password requirements, email OTP,
existing customer and admin login, 1-hour idle timeout, cPanel/Telegram,
Dynadot and NOWPayments features remain intact.

## Test after Render deploy is Live

- In a **signed-out** or incognito browser, open:
  `https://hostnova.world/#/register`
- Confirm that step 1 appears with name, username, email and phone.
- Open `https://hostnova.world/#/login`, tap **Register**, and confirm the same
  3-step page opens.
- Open `https://hostnova.world/admin#/login`, tap **Register**, and confirm it
  opens the *public customer* registration page instead of returning to admin
  login.
- Complete the three steps with a never-used email, receive a verification
  email, and enter the code. The live email/database flow must be verified.
- Check the Render deploy log if any real form submission fails.

If you are already signed in as an existing account, sign out first. The
website deliberately prevents opening an anonymous sign-up form over an
existing authenticated session.

## Verification

`node --check public/app.js` succeeded. `node --test` passed 200 tests locally,
including new tests rendering both login modes and verifying all registration
navigation links. No live Render/Neon/Resend registration attempt is claimed.
