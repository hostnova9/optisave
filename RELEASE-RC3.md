# RC3 — Recovery and incident management

Private test only. No new database migration. Owner > Financial Oversight > Recovery & Incidents. Manual checklist and JSON export, not an automated backup or incident database. No credentials or customer data in reports. Keep evidence in restricted encrypted storage.

## Recovery runbook
1. Verify Neon backup/restore retention for the actual plan; record UTC backup timestamp, branch, and access owner. Proposed RPO 24h and RTO 4h are targets, not measured guarantees.
2. Use a restricted isolated Neon branch or separate project restored to the selected point. Never overwrite the active database. Disable scheduler, outbound email and payment integrations in the isolated environment; use separate credentials and test-only keys. Do not publish restored customer data.
3. Validate schema, row counts, wallet/ledger totals, locked balances, pending transactions and fee reversals. Run read-only reconciliation and document differences. Verify access controls. Do not replay payments blindly; verify provider references and idempotency first.
4. Record actual recovery duration and data loss window. Require owner and financial reviewer approval before any cutover. Preserve original database and evidence; coordinate with payment partner before resuming processing. Delete isolated drill data according to retention policy.
5. For a real incident, restrict access and suspend affected processing using authorized operational controls; preserve logs and timestamps; investigate scope; coordinate with counsel and partner on required notifications; validate recovery and monitor. Do not mark closed until evidence is reviewed.
6. Roll back application via previous known-good Cloudflare deployment; check schema compatibility and deployment version. Database rollback is separate and must be approved after reconciliation.

No automated backups, restore execution, incident notifications, or persistent incident tracking are implemented in RC3. Live drills remain required.
