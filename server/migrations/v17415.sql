CREATE TABLE IF NOT EXISTS transaction_test_fees (
 transaction_id BIGINT PRIMARY KEY REFERENCES transactions(id),
 kind TEXT NOT NULL CHECK(kind IN ('Deposit','Withdrawal','Emergency Withdrawal')),
 gross_kobo BIGINT NOT NULL CHECK(gross_kobo>0),
 fee_kobo BIGINT NOT NULL CHECK(fee_kobo>=0 AND fee_kobo<gross_kobo),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reversed_at TIMESTAMPTZ
);
