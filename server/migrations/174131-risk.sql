CREATE TABLE IF NOT EXISTS reconciliation_runs (
 id BIGSERIAL PRIMARY KEY, run_day DATE UNIQUE, source TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), summary JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS reconciliation_alerts (
 id BIGSERIAL PRIMARY KEY, kind TEXT UNIQUE NOT NULL, severity TEXT NOT NULL, match_count INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved')), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reconciliation_actions (
 id BIGSERIAL PRIMARY KEY, alert_id BIGINT NOT NULL REFERENCES reconciliation_alerts(id), admin_id BIGINT NOT NULL REFERENCES admins(id), status TEXT NOT NULL, note TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
