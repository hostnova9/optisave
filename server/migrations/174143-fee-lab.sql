CREATE TABLE IF NOT EXISTS fee_test_ledger (
 reference UUID PRIMARY KEY,
 admin_id BIGINT NOT NULL REFERENCES admins(id),
 kind TEXT NOT NULL CHECK(kind IN ('Deposit','Emergency Withdrawal','Withdrawal')),
 gross_kobo BIGINT NOT NULL CHECK(gross_kobo>0),
 fee_kobo BIGINT NOT NULL CHECK(fee_kobo>=0 AND fee_kobo<gross_kobo),
 policy JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fee_test_reversals (
 reference UUID PRIMARY KEY REFERENCES fee_test_ledger(reference),
 admin_id BIGINT NOT NULL REFERENCES admins(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
