# HostNova v5.47 — Neon Saver (built on v5.46)

## Goal
Lower idle Neon compute consumption while preserving all customer records,
transaction history, customer-facing OxaPay/Dynadot payment events, Message Centre,
and cPanel payment workflows. This release does **not** restore an already suspended
Neon project or guarantee that ongoing traffic will stay below free limits.

## What changed

- `HOSTNOVA_NEON_ECO_MODE=true` is the default. Add it in Render to make the
  choice explicit. Set to `false` only if the administrator accepts the higher
  recurring compute usage and faster fallback reconciliation.
- Combined backend backup reconciliation plus outbox retry every 30 minutes,
  rather than domain scans every 90 seconds and empty email-queue checks every 8 seconds.
- Queued email is still sent promptly when new work arrives. Active batches continue
  until the backlog is drained; only **idle** polling slows down.
- Payment webhooks and payment-check buttons are unchanged and still perform
  immediate verification. If a webhook cannot be delivered, the background
  safety scan may take up to approximately 30 minutes, or the customer/admin can
  use Check Payment. Invoices must NEVER be marked paid without verification.
- Pool maximum reduced to 4 in eco mode; connections idle-close after 10 seconds.
- Customer-facing order polling and admin activity polling reduced to 3 minutes,
  and cPanel browser polling skips hidden tabs. Customer session activity
  updates every 3 minutes during genuine user activity; the 1-hour
  inactivity policy is unchanged.

## Deployment

1. Back up Neon and use existing project/`DATABASE_URL` (never create a new
   empty database to dodge quotas or delete paid domain histories).
2. Upload the extracted update contents into GitHub preserving folder paths,
   or use the complete ZIP from the release. Auto-deploy via Render.
3. Set `HOSTNOVA_NEON_ECO_MODE=true` (optional, on by default).
4. Confirm Render `/health` has `database: connected`, check customer login,
   OxaPay invoice generation, payment callbacks, registration and messaging.
5. Review **Neon Dashboard → Usage**, 24–48 hours later and throughout the month.

## Diagnosing free limits

Neon Free as of October 2026: 100 CU-hours per project/month and 1 GB database
storage per project. 0.25 CU running 24/7 for 30 days uses approximately 180
CU-hours. Scale to zero only helps if the app stops waking Postgres.

- If **compute hours** are exhausted, deleting data doesn't replenish them.
- If **storage** is full, back up first, measure table sizes, then archive safe
  nonessential logs; NEVER delete customers, crypto payment evidence, domain
  orders or registration records.
- The database may remain suspended until the project's usage cycle resets.
  Restart the existing Render service when Neon resumes if `/health` remains
  `not_connected`, since this server initializes its DB connection at startup.
- Don't promise free 24/7 service for a commercial checkout: traffic, email
  throughput and background activity may still exceed quotas.

Read-only Postgres storage report (run only while Neon is connected):

```sql
SELECT relname AS table_name,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_catalog.pg_statio_user_tables
ORDER BY pg_total_relation_size(relid) DESC LIMIT 20;
```

Do not modify login/API keys, OxaPay or Dynadot settings to save compute.
