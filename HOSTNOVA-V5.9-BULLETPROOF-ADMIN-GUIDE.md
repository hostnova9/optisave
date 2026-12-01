# HostNova v5.9 — Bulletproof cPanel + organised Admin Centre

## Changes

- Two public monthly cPanel hosting plans: **Bulletproof cPanel — $30/month** and **Bulletproof cPanel + Extra IP — $45/month**. Extra IP subject to actual availability. Both products are subject to applicable law, platform terms and acceptable-use restrictions. No guarantee of ignoring lawful abuse reports or takedowns.
- Public homepage advertises Bulletproof Anti-Red cPanel hosting. Its rotating banner also appears in the customer dashboard.
- Admin Centre (`https://hostnova.world/admin`) uses six organised categories: **Overview, cPanel & payments, Advertising banners, Domains, Finance, Settings**. Support is accessible from the sidebar.
- Admin may edit monthly cPanel plan prices and visibility in Neon without redeploying; previously issued invoices retain their original price. Historic legacy plan orders remain intact, but legacy plans are no longer shown to new customers.
- Admin may edit the headline, highlighted line, description, tag, button label/destination, and visibility of each of the four banner slides. Banner content is shared by homepage and dashboard. The button can only point to an allowed internal HostNova route.
- Direct cPanel crypto checkout has **two independent controls**: a private Render environment master flag and an Admin Centre on/off switch. It additionally requires a configured wallet and credential encryption key. NOWPayments remains **domain-purchases only**.
- Route changes and admin tab selection scroll the page to the **top**; in-page section links such as 'Explore plans' still scroll to their proper heading.
- Existing seven-day remembered sessions with 20-minute email OTP renewals are preserved.

## Deployment (same Render service + same Neon database)

1. Extract the ZIP and upload **the contents inside** `HostNova-Windows-Web-v5.9` to your existing GitHub repository. Keep the existing root layout; do not nest everything under a new folder. Use GitHub **Commit changes**.
2. **Do not upload `.env`**. Do not rotate or reset Neon without a specific reason; v5.9 creates only the new plan rows and a settings row, preserving customers, orders and invoices.
3. Confirm `package.json` shows `5.9.0` and GitHub's latest commit includes the changed `server.js`, `public/app.js`, `public/dashboard-v3.1.css`, `public/index.html`, `public/admin.html`, and new `lib/marketing.js`.
4. On Render, **Manual Deploy → Deploy latest commit** if auto deploy does not trigger.
5. Open `/admin` and choose **cPanel & payments**. Confirm the two prices and inspect the direct crypto receiving wallet network and address.
6. In Render Environment add or confirm private `MANUAL_CPANEL_SECRET_KEY` (a **base64-encoded 32-byte key**; generate privately using `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`) and set **`ENABLE_DIRECT_CPANEL_PAYMENTS=true`** only if prepared for **real customer invoices**. Save environment settings and redeploy/restart. Never expose secrets in a screenshot.
7. Under Admin Centre → cPanel & payments, configure/enable your wallet. Then tick **Accept new direct cPanel payments** and Save. If a prerequisite is missing, the server rejects activation and describes what's missing.
8. Under Admin Centre → Advertising banners, adjust any prices mentioned in custom marketing copy after changing plan prices.
9. To test, sign in as an independent **verified customer** and visit **cPanel hosting**. Order the $30 plan on a supported enabled network. Confirm the invoice shows **$30.00**, correct network, and your own wallet address. Do not send money until you personally verify the destination. Send a **real payment only if you want to test actual settlement**, and independently verify transaction details on chain. Only then click **Confirm payment** from the owner Admin Centre order queue.
10. Confirm status changes from **Awaiting payment** to **Pending activation**. Set up the cPanel account yourself, then use the admin order form to deliver HTTPS login URL, cPanel username and an encrypted temporary password. Confirm it appears in the customer's dashboard.

## Important caveats

- HostNova **does not** automatically verify blockchain payments, provision cPanel accounts, or allocate extra IPs. Those are administrator responsibilities.
- An invoice is a USD-denominated amount with a direct wallet address. It does not lock a cryptocurrency exchange rate or generate an exact coin amount. Confirm the coin equivalent with the customer before accepting funds. Wrong-network payments may be unrecoverable.
- Enabling payments exposes an address for **new invoices only**. Disabling doesn't cancel obligations on previously issued invoices.
- Advertising claims must reflect your real service specifications and relevant hosting-provider rules; Bulletproof/Anti-Red is not a promise that illegal use or valid takedown requests will be ignored.
- **Live Render/Neon/wallet transactions have not been executed in this local build.** Tests cover code and offline interface behavior, not production deposit settlement.
