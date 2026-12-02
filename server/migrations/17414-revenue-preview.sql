CREATE TABLE IF NOT EXISTS revenue_fee_proposals (
 kind TEXT PRIMARY KEY CHECK(kind IN ('Deposit','Emergency Withdrawal','Withdrawal')),
 mode TEXT NOT NULL CHECK(mode IN ('flat','percent')),
 rate NUMERIC(12,2) NOT NULL CHECK(rate>=0 AND ((mode='percent' AND rate<=100) OR (mode='flat' AND rate<=1000000))),
 updated_by BIGINT REFERENCES admins(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS revenue_fee_proposal_history (
 id BIGSERIAL PRIMARY KEY, admin_id BIGINT NOT NULL REFERENCES admins(id), proposal JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
