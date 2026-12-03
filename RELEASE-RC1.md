# OptiSave 1.75.0-rc.1 — private sandbox preparation candidate

This is a consolidation of V1.74.17, not a production launch or regulatory approval. No new financial behavior or schema migration. Keep the existing Cloudflare Access restriction, PAYMENT_MODE=test, ENABLE_DEV_WALLET=false, FINCRA_SANDBOX_ENABLED=false, and separate test database. Use test credentials only. Actual fees remain disabled. Do not use real customer funds or identity records in testing.

## Deploy
Back up the existing test database and retain the previous Git commit and ZIP. Confirm all previously required migrations are installed; do not rerun schema initialization against an existing database. Review server/migrations and existing deployment settings. Upload source to the existing test repository, build and deploy. Confirm /__deployment returns 1.75.0-rc.1. Verify unauthorized access is denied and the owner sidebar shows the new version. Roll back to the previous commit if acceptance fails; investigate database effects separately rather than blindly restoring a database.

## Acceptance gate (all pending live verification)
Use V1.74.17-TEST.md for the detailed test scenarios. Record date, tester, expected and observed outcomes, anonymized transaction references and before/after balances. Never record credentials or PINs.

| Gate | Required evidence | Status |
|---|---|---|
| Access and identity | Unauthorized requests denied, OTP and role checks | Pending |
| Deposits | Provider test success/failure, repeated verification credits once | Pending |
| Savings | Lock, allocation, daily, KoloPocket, pause and maturity balances | Pending |
| Emergency | Half-duration, once-only, remaining locked amount limit, DEW | Pending |
| Sponsor | Acceptance, funding, pause, maturity, no emergency | Pending |
| Withdrawals | Test success/failure, cancellation, reversal, fee ledger | Pending |
| Reconciliation | Internal balances agree, investigate all discrepancies | Pending |
| Scheduler | 5 AM WAT allocation and reconciliation afterward | Pending |
| UX | Mobile and desktop dialogs, PIN masking, cancellation, navigation | Pending |
| Recovery | Restore isolated backup, verify records and access | Pending |
| Security | Independent review, dependency and authorization testing | Pending |
| Regulatory | Counsel and partner review, safeguarding, KYC/AML, privacy, approval as applicable | Pending |

Run npm run test:rc for local automated checks. These do not replace live acceptance, penetration testing, or provider reconciliation. No production launch until the relevant gates are signed off. Regulatory sandbox application and admission are separate processes.
