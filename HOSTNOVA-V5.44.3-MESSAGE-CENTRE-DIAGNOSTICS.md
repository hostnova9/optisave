# HostNova v5.44.3 — Message Centre

This update retains OxaPay, Dynadot, domain checkout and cPanel lifetime totals.

## Test in the live Admin Centre

1. Open **Admin Centre → Message Centre**. Choose one genuine registered customer.
2. Enter a short subject and message; **untick Also email**. Send. Inspect the customer's authenticated inbox. Sending to owner email will not work unless it is also a registered customer.
3. Repeat with **Also email** checked only for a verified customer and only if your `RESEND_API_KEY` and `EMAIL_FROM` are configured. Check Message Centre email queue counts and the Resend dashboard (acceptance does not guarantee inbox delivery).
4. If the request fails, note the `HN-...` reference displayed. In **Render → HostNova → Logs** search that exact reference. It records status, route and Postgres error category, not message content or credentials.
5. Example: `42P01` = missing database table; `42703` = missing column; `42501` = permission denied; `23503` = foreign-key constraint issue. These are diagnostic categories, not proof of a particular problem without the live log.
6. If the send succeeds but history refresh fails, you will now see **Message saved** plus a separate refresh warning. Do not resend blindly; check the recipient inbox.

Do not post Resend API keys, Neon database URL or personal message contents in screenshots.

## Deployment

Use the update ZIP only if v5.44.2 is currently deployed. Extract files and upload them into matching GitHub repository folders, commit, and allow Render to redeploy. The complete ZIP is also provided, but never overwrite a version newer than v5.44.2 without merging.
