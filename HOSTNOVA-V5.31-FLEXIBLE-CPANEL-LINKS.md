# HostNova v5.31 — Flexible cPanel Login Links (Full Project)

This **complete release includes every change from v5.30**, including the compact cPanel order **Manage** button, the Telegram activity and customer-support notifications, the customer messaging centre, payment confirmation/cPanel delivery email queue, 1-hour inactivity sessions, saved cPanel invoices, and the existing Dynadot + NOWPayments integrations.

## Fixed

- cPanel delivery and cPanel **Manage** forms accept `https://server.example.com:2083`, `http://server.example.com:2082`, `www.server.example.com`, `server.example.com`, and `server.example.com:2083`.
- Admin forms now use a URL-friendly text field instead of HTML `type=url`, which rejected scheme-free addresses before they reached the server.
- Server validates and stores an **absolute** HTTP(S) link. Address-only entries default to **HTTPS**. Explicit `http://` stays **HTTP**, including its port, path and query string.
- Customer cPanel dashboard links work correctly even for older, scheme-free values, and the HTTP-only links receive a security warning.
- Explicit HTTP navigation is not silently rewritten to HTTPS by HostNova's `upgrade-insecure-requests` CSP directive. The rest of the site's CSP protections and HTTPS configuration remain in place.
- Disallows non-web schemes, embedded URL passwords/usernames, spaces and malformed links.

**Security:** A cPanel login over `http://` transmits credentials without TLS encryption. Prefer HTTPS where the hosting server supports it; use HTTP only if necessary and trusted.

## Install

For the complete project, extract `HostNova-Windows-Web-v5.31-FULL-FLEXIBLE-CPANEL-LINKS.zip`, upload its contents into the **existing** HostNova private GitHub repository, preserving folder structure, commit and deploy to Render. Do not upload `.env` credentials or local database files; `.env.example` contains placeholder configuration only. No new environment variables or database migrations needed for this change.

After deployment, Admin → cPanel & Payments → any Pending order **Activate** or delivered order **Manage** → enter e.g. `www.server.example.com:2083` or `http://server.example.com:2082` and save. Open customer's cPanel link to confirm correct destination. For an already active order without a password change, leave New temporary password blank.

Check application unit tests with `node --test`. Live hosting server login URLs cannot be verified offline.
