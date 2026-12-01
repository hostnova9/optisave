# HostNova v5.29 — Compact delivered cPanel orders

In your existing **Admin Centre → cPanel & payments**, pending invoices and orders awaiting payment review remain expanded for action. After you deliver cPanel access, the order becomes a compact **Active** row displaying website, customer, plan, price, invoice and status.

Click **Manage** to expand only that row, view the stored cPanel login URL and username and edit them. The temporary password input is **optional for an already-active order**: leave empty to preserve the current secret (including its previous one-time reveal state), or enter a new 12–128 character password to rotate it. Click Save cPanel changes. Close collapses without changing anything. Passwords remain encrypted and are never included in email. Updating login information sends the user a dashboard notice and email copy via the existing Resend email queue; the email is queued, not guaranteed delivered.

New cPanel activation **still requires** a password and payment verification. No payment, registrar or other customer account logic is changed. Customers' cPanel details are unchanged until an admin saves them.

## Deployment
If production is currently v5.28, upload the **changed-files ZIP** to GitHub preserving folders, commit and deploy Render. No additional environment variables or database tables are needed. If production is older than v5.28, use the full ZIP instead.

## Check
1. Open Admin Centre → cPanel & payments. Active services should be small rows, each with **Manage**.
2. Click Manage, change the cPanel URL or username, leave password blank and save; confirm the new values persist after refresh.
3. Open Manage again, enter a new temporary password only if you really intend to rotate the credential; verify the customer can securely reveal the new password once.
4. Verify the customer inbox message and queued email (the Resend provider controls actual delivery).
5. Check unpaid and pending orders still show the confirmation and activation forms.
