# HostNova v5.38 — Address selection and domain invoice lifecycle

This is a cumulative update based on **v5.37**. It preserves the earlier HostNova domain, customer authentication, cPanel, Telegram, messaging, and finance features.

## Customer information

- Countries are selectable from a 249-entry ISO 3166-1 two-letter dropdown in registration and domain registrant forms. The registration database stores both the full country name and its ISO code.
- Google Places (New) address suggestions can appear in both forms when **both** `GOOGLE_MAPS_BROWSER_KEY` and `GOOGLE_PLACES_SERVER_KEY` are configured on Render. A selected Google Place ID is checked on the backend against the expected country before saving it as Google-checked. This is NOT proof of ownership, residence or identity; requests for KYC verification must use a separate process.
- Manual address fallback remains available (including when the Google API is not configured or fails), and these entries are explicitly flagged **unverified** in Admin Centre.
- Admin Centre → Users → View displays account contact fields, address, country, Google-check status, support activity, domain registrant details, orders, and audit history. Password hashes, passwords, tokens and cPanel credentials are not included in these views.

## Google Cloud setup (optional paid external service)

1. In Google Cloud Console, set up a Cloud project with billing and enable **Maps JavaScript API** and **Places API (New)**.
2. Create a browser/API key, restrict it to HTTP referrers for `https://hostnova.world/*` (and `https://www.hostnova.world/*` if used), and restrict it to Maps JavaScript API/Places API (New) as appropriate to the Google Cloud UI. Set `GOOGLE_MAPS_BROWSER_KEY` in Render Environment.
3. Create a **separate server-side** API key for Places API (New); restrict its use to the API. Set `GOOGLE_PLACES_SERVER_KEY` in Render Environment. Never commit the server key to GitHub.
4. Redeploy, open a fresh new-customer sign-up and domain purchase checkout, choose a country, and enter/select an address. Verify Admin Centre shows `Google place ID checked by HostNova` for successfully validated selected places.
5. Google Places costs money depending on usage. Set billing budgets and quotas; enable address data retention and privacy disclosures consistent with the Google Maps Platform terms and applicable law.

Both keys are **optional**: without them, forms continue accepting manual addresses marked unverified. Google address suggestions are not the same as government's proof of address.

## Domain invoice / payment lifecycle

- Creating a domain invoice persists the NOWPayments payment reference, amount, network and wallet instructions in **Neon**. Closing the popup, navigating away or being logged out never deletes a payable invoice. The same invoice can be reopened from **View Cart** or **Domain Centre** after signing in.
- New invoices have a **30-minute HostNova payment deadline** (`expires_at`, stored server-side); the UI shows a live mm:ss countdown. The backend checks NOWPayments status and expires unpaid invoices via the reconciliation sweep (roughly every 90 seconds) after their deadline.
- A customer can explicitly cancel an unpaid invoice using **Cancel invoice**. Before cancelling, HostNova checks the NOWPayments payment record. In-progress, partial, mismatched or already paid invoices cannot be cancelled automatically. Cancellation only closes the HostNova checkout offer: it **does not cancel any blockchain transaction** or guarantee the provider will stop accepting transfers.
- If funds arrive after expiration or cancellation, the callback is reconciled to **Needs Review**; HostNova does not auto-register the domain. Support must investigate late funds and determine whether a refund or separately authorized fulfillment is appropriate.
- After **24 hours**, abandoned **cart selections** are removed from the locally saved cart, and expired unpaid invoice shortcuts disappear from the cart. Original invoice/transaction records remain in Neon history for accounting, audit, reconciliation and support. We deliberately never hard-delete financial records because a late callback or dispute may occur.
- Previously existing invoices without `expires_at` retain their original lifecycle (no retroactive 30-minute expiration). New invoices are subject to the new timing policy.

**The 30-minute deadline belongs to HostNova; NOWPayments may apply a different provider-side time limit.** Never transfer cryptocurrency to a cancelled, expired or invalid invoice address. Do not issue a second invoice after a payment has started until support has verified the original transfer.

## Deployment

Use the **complete ZIP** or the **changed-files ZIP** when coming directly from v5.37. Preserve the existing project folders in the private GitHub repository. Do not upload any real `.env` or API secrets. Render deployment performs additive PostgreSQL column migrations; existing customer records, domain payment records and cPanel invoices are retained.

## Verification before opening checkout to customers

1. From an incognito window, create a test account; confirm the three-step registration and country dropdown.
2. If Google keys are configured, select a Google result and check the Admin Centre account record. Separately test manual-entry fallback.
3. Search a low-cost `.site` or `.online` domain and generate an invoice (do not pay just to test the cart). Close its popup, sign out, sign back in, and reopen the SAME invoice in the cart.
4. Confirm the timer appears and that cancellation works ONLY for an unpaid provider invoice. Check that the original appears in historical invoices.
5. For a time-controlled test, create another unpaid invoice and wait for the deadline; inspect its server status after the periodic reconciliation and confirm expired instructions can no longer be opened.
6. Check admin domain-order history; no settlement may be assumed from a customer's click. An expired or cancelled paid invoice must require support review, not an automatic Dynadot registration.
7. Confirm the existing Telegram, cPanel, OTP and finance functionality using the production environment.

Automated unit/source tests and source syntax checks have been run locally. **The live Google APIs, NOWPayments, Render deployment and Neon persistence have not been exercised from this environment.**
