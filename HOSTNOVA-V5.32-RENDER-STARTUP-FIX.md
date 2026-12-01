# HostNova v5.32 — Render Startup Fix (full project)

## Cause

Render logs from deployment commit `568b309` show:

```text
ReferenceError: Cannot access 'ownerOnly' before initialization
at Object.<anonymous> (/opt/render/project/src/server.js:1815:51)
```

The admin Telegram test endpoint registered `auth,ownerOnly,...` around line 1815, but the `const ownerOnly` function was declared later (around line 1988). Node executes Express route registrations top to bottom at startup. Accessing a `const` before initialization throws, stopping the process with code 1. The port-binding error is a consequence of startup failure, not a port configuration issue.

## Fix

`ownerOnly` is now declared once, immediately after `auth` and `admin`, before the first route that uses it. It still enforces both `role==='admin'` and `auth_source==='env_owner'`. Staff admins remain blocked from owner-only APIs.

All v5.31 features are retained, including flexible cPanel login links, compact delivered orders, customer support Telegram notifications, cPanel email notifications, customer directory/messages, 1-hour inactivity sessions, saved invoices and domain provider integration.

## Deploy through GitHub website

**Fastest route:** Open your private GitHub `hostnova9/hostnova` repository on branch `main`. Replace just the *root-level* `server.js` with the v5.32 file, and commit. Ensure you do not create a nested folder; the deployed file must remain `/server.js` in the repository. Render should auto-deploy the commit if Auto-Deploy is enabled. Don't initiate duplicate manual deployments while it builds.

**Full release:** Extract the v5.32 full ZIP, upload its contents into the existing repo keeping the same folder structure, and commit. Do **not** delete your Neon database or change secret Render environment variables. Do not upload `.env`, `node_modules`, or local data files.

## Verification

- Check Render → HostNova → Deploys / Logs. Expect Node to start without `ownerOnly` ReferenceError and the new commit to show **Live**.
- The previous commit `5b9c8fd` may remain Live while the broken `568b309` deploy fails; a new successful commit is needed for the new features to go live.
- Open `https://hostnova.world/health` and then `https://hostnova.world/admin` to test admin login/OTP and the new Telegram activity test button.
- Run `node --test` for offline regression tests, including the new module-route-registration smoke test.

No production API calls, payments, account creation, or real emails are performed by the offline tests. Live deploy still requires a final check on Render.
