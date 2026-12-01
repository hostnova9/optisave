# HostNova v5.16 · Faster page navigation

This update builds directly on v5.15 and preserves the three-step registration, OTP on every login, rolling 20-minute **inactivity** logout, admin isolation, cPanel QR invoices, admin payment review and manual delivery.

## Improvements
- **Instant page transition:** Clicking a route renders that page from already available state instead of keeping the previous page visible until every network request finishes. A slim progress bar appears only while new server data loads.
- **Parallel page loading:** Independent resources (orders, wallets, domains, customer hosting, admin overview, settings and revenue) load together rather than one after another. A failed endpoint no longer blocks other successful sections.
- **Faster launch:** Public config and existing session are fetched in parallel. Independent public database settings are queried in parallel on the server.
- **Less activity overhead:** Moving or scrolling does not constantly reschedule the logout timer. Session heartbeat is limited to one request per 45 seconds during *real interaction*, never in the background. The backend still enforces the rolling 20-minute idle timeout.
- **No loss of typed forms:** Background refresh will not replace a form while a visitor is actively editing an input.
- **Stale navigation protection:** An outstanding response for a page you have left cannot redraw that old page over the new one.

## Deployment
Upload the changed files and commit to the same GitHub repo, then deploy on Render. Do not upload `.env`, touch private secrets, replace the Neon DB or re-create Render. Verify that Render reports the new commit. Test a customer sign-in and Admin OTP login, then navigate Dashboard → Hosting → Domains and back. Confirm admin sections and cPanel invoices as well.

## Expectations & limits
Navigation should show the next page immediately **when the browser has already loaded the application**. Live balances, orders, and admin totals still depend on Render/Neon network round-trips. A sleeping Render service or slow database cannot be made instant by frontend changes; check Render response times and cold starts if data still loads slowly. The one-time initial app download and auth check also still require network access.
