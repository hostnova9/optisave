# HostNova v5.46 — Message Centre broadcast recovery

Based on HostNova v5.45 (includes OxaPay, Dynadot safeguards, cPanel lifetime revenue, and v5.44.3 Message Centre diagnostics).

## Problem reproduced from user report

A specific customer can receive a Message Centre message, but choosing **All existing registered customers** with **Also email verified recipient(s)** enabled returns a generic request error (`HN-385F4741`). The exact live PostgreSQL error is available only in Render logs and was not independently confirmed.

## Changes

- Replaces the legacy bulk email INSERT using PostgreSQL `gen_random_uuid()` and an implicitly typed UUID concatenation with a bulk JSONB recordset whose unique queue IDs are generated securely by Node.js. Keeps a single parameterized insertion for up to 500 verified, active email recipients.
- Wraps the bulk email queue portion of an in-app broadcast in a database savepoint. If queuing encounters a PostgreSQL error, the message remains published in HostNova inboxes and an email queue failure is reported separately with a safe, searchable `HN-...` reference. A response must never call an email delivered just because it was queued.
- Defaults **Also email** to unchecked, including on the All Customers selection. Service notices may use verified email copies; marketing email requires permission/opt-in and an unsubscribe path and should not be sent as an unsolicited broadcast.
- Retains the 500-recipient cap, owner-only permissions, server-side validation, account checks, historical inbox scoping, email retry mechanism, and all prior project features.
- New automated tests for bulk payloads, unique event keys, parameterized insert, savepoint recovery, and UI behaviour.

## Safe live test after deployment

1. Open HostNova Admin Centre > Message Centre > Sent Messages. Search for the previously attempted announcement and verify whether it appeared before retrying. If already present, do not resend it.
2. Select **All existing registered customers** and **untick Also email**. Send a brief in-app **service** notice and check delivery by signing into a registered customer account.
3. For a legitimate service notice only, explicitly tick Also email after verifying Resend, `RESEND_API_KEY`, and `EMAIL_FROM`; the API may queue up to 500 verified active accounts. Check both the HostNova queue status and the Resend dashboard. Provider acceptance != inbox delivery.
4. If there is a warning, find its `HN-...` reference in Render > HostNova > Logs. The log lists a safe SQLSTATE/error class without including recipient data or message contents. The original `HN-385F4741` reference can also be searched in the prior logs.
5. For marketing emails, first build a customer marketing-consent subscription workflow (opt in and unsubscribe); use in-app announcements for now.

## GitHub deployment

If **v5.45** is your current installed build, extract the **UPDATE-FROM-v5.45** ZIP, upload its files to their matching repository paths, commit, and let Render redeploy. If you are not sure of the installed version, use a development branch or check the HostNova build meta tag before deploying. The COMPLETE ZIP contains the whole project from the v5.45 source plus these changes.

No additional environment variables or database migrations are required for this update. No changes to OxaPay, Dynadot, payment handling, cPanel records, or existing customer accounts.

## Verification

`npm test` / `node --test` — 260 local automated tests passed. Live email broadcasting and the original production SQLSTATE have not been verified without access to Render logs and database.
