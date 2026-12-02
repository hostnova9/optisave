CREATE TABLE IF NOT EXISTS compliance_cases (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id),
 category TEXT NOT NULL CHECK(category IN ('kyc','transaction','screening','other')),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','closed')),
 risk TEXT NOT NULL CHECK(risk IN ('low','medium','high')),
 created_by BIGINT NOT NULL REFERENCES admins(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS compliance_case_events (
 id BIGSERIAL PRIMARY KEY, case_id BIGINT NOT NULL REFERENCES compliance_cases(id),
 actor_id BIGINT NOT NULL REFERENCES admins(id), status TEXT NOT NULL,
 note TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_events_case_idx ON compliance_case_events(case_id,id);
