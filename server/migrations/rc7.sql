BEGIN;
CREATE TABLE IF NOT EXISTS compliance_customer_risk (
 user_id BIGINT PRIMARY KEY REFERENCES users(id), risk TEXT NOT NULL CHECK(risk IN ('low','medium','high')), reason TEXT NOT NULL, actor_id BIGINT NOT NULL REFERENCES admins(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS compliance_risk_events (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id), risk TEXT NOT NULL CHECK(risk IN ('low','medium','high')), reason TEXT NOT NULL, actor_id BIGINT NOT NULL REFERENCES admins(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
COMMIT;
