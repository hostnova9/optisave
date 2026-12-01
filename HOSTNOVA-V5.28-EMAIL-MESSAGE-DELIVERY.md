# HostNova v5.28 — cPanel Email Notifications + Message Centre Delivery

This release builds on v5.27, retaining the same Admin Centre and the one-hour rolling inactivity timeout.

## Fixes

1. **cPanel payment verification**: when an administrator verifies a direct crypto transaction on-chain, the customer's order becomes Paid / Pending Activation. The same database transaction also creates a private inbox notification and queues a branded email confirmation. This is not automated crypto settlement.
2. **cPanel account delivery**: after the administrator enters the HTTPS cPanel login address, username and temporary password and activates the account, HostNova queues another branded email with the URL, username and invoice reference. The password is encrypted in HostNova and can only be revealed in the signed-in customer account; it is never emailed in plaintext.
3. **Admin Message Centre**: all/direct messages always appear in the customer's authenticated Messages page. The administrator can additionally select **Also email verified recipients**. Messages to all registered users remain visible only to users who registered at the time of publication. A bulk email copy is limited to the first 500 verified, active recipients **per announcement** (greater audiences require a dedicated email platform).
4. **Better visibility**: admin messages show counts of email copies queued, accepted by Resend, and failed. Click **Refresh delivery statuses**. Accepted ≠ inbox-delivered; consult Resend dashboard for actual delivery/bounces.
5. **Dashboard unread visibility**: the customer's messages are freshly loaded when opening the dashboard or message centre.

## Configuration

Use the existing verified Resend sender settings on Render; no new private keys are needed:

- `RESEND_API_KEY`
- `EMAIL_FROM` (e.g. `HostNova <verify@hostnova.world>`)

Never commit `.env` or expose API keys in screenshots. Retain the existing `DATABASE_URL`, cPanel security key, customer database, OTP, Dynadot, NOWPayments and Telegram settings.

The new table `outbound_emails` is automatically created during database initialization (the database role needs CREATE TABLE permission). Failed email attempts are retried in the background, even after a Render restart. This lets invoice/payment actions complete without waiting for an email provider request.

Provider acceptance is **not proof of final email delivery**. Resend may bounce or filter a message; check the Resend Emails dashboard. The app currently tracks queued / provider accepted / failed, not final delivery/webhook callbacks.

## Validate after deployment

1. Open `https://hostnova.world/admin`, go to **Message Centre** and choose a genuine verified **customer** (not the owner-admin email, unless that address has a separate customer account). Send a short message with **Also email** checked. Verify it appears in the customer's `https://hostnova.world/#/inbox`; then check email inbox, spam folder and the Resend activity log. Refresh the status counter after the next queue run. An in-app message should still work even when email sending is disabled.
2. Use an existing **unpaid test cPanel order**; do not fabricate payment proof. After a real on-chain verification, click Confirm Payment. Confirm both the Pending Activation state and customer email.
3. Deliver a *test* cPanel access URL and username only after a payment is verified. Confirm the customer receives the activation email. Log in to retrieve the temporary password with the existing one-time reveal control.
4. Check **Render → Logs** if outbound messages remain queued or fail; check Resend for actual delivery status.
5. Do not enable charged Dynadot registration until the separate domain tests and balance checks are ready.

## Security

- Customer cPanel passwords never enter outbound email bodies or the email queue.
- The email queue uses a unique event key and Resend's `Idempotency-Key` header to suppress duplicate sends on retries (Resend's documented idempotency window is 24 hours).
- No email is sent to unverified addresses from the Admin Message Centre; direct in-app messages may still be delivered.
- On bulk email copies, do not use this for unsolicited marketing. Use proper consent and unsubscribe controls for advertising.
