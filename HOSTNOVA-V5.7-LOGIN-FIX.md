# HostNova 5.7 login troubleshooting & deployment

## Explanation
The HostNova login POST route already requires a password. There is no email-only login in the supplied code. The customer session cookie is valid for seven days, so an already-signed-in user does not re-enter the password. Additionally, production static JavaScript previously had a one-hour browser cache lifetime, so old code could appear after redeployment.

## Fix in v5.7
- The sign-in screen explicitly asks for email and password.
- Existing sessions display a prominent Sign out & sign in button.
- The app HTML/JS/CSS uses no-store caching, and entry files include versioned script URLs.
- Nothing about password validation, Neon users, OTP, Dynadot, NOWPayments, or owner credentials has been weakened or reset.

## Deploy
1. Extract this archive. In your existing GitHub repo, upload the **contents** of the HostNova-Windows-Web-v5.7 directory to the repo root (the directory containing server.js and package.json). Never upload .env or node_modules.
2. Commit changes to the branch linked to Render (typically main). In the repo, open package.json and confirm version 5.7.0.
3. On your existing Render web service, verify the latest deployment corresponds to that commit, or choose Manual Deploy -> Deploy latest commit. Do not recreate the service or database.
4. Test https://hostnova.world/#/login in a private/incognito tab. Email address and password should both be shown. A successful password is required before OTP onboarding verification.
5. In the normal browser, if it says You are already signed in, click Sign out & sign in as someone else and sign back in.

## Security
The session lasting seven days is intentional and does not mean login bypasses password. If you want password prompt on every new visit, that is a different session-policy change.
