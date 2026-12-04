BEGIN;

CREATE TABLE IF NOT EXISTS instructor_articles (
 id BIGSERIAL PRIMARY KEY, seed_key TEXT UNIQUE, title TEXT NOT NULL, category TEXT NOT NULL, body TEXT NOT NULL,
 audience TEXT NOT NULL CHECK(audience IN ('all','owner','support','assistant')),
 status TEXT NOT NULL CHECK(status IN ('draft','published','archived')), revision INTEGER NOT NULL DEFAULT 1,
 updated_by BIGINT REFERENCES admins(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS instructor_revisions (
 article_id BIGINT REFERENCES instructor_articles(id), revision INTEGER NOT NULL, snapshot JSONB NOT NULL,
 actor BIGINT REFERENCES admins(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(article_id,revision)
);
CREATE TABLE IF NOT EXISTS instructor_acknowledgements (
 article_id BIGINT NOT NULL, revision INTEGER NOT NULL, admin_id BIGINT REFERENCES admins(id), acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(article_id,revision,admin_id), FOREIGN KEY(article_id,revision) REFERENCES instructor_revisions(article_id,revision)
);



CREATE TABLE IF NOT EXISTS instructor_resources (
 id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, audience TEXT NOT NULL CHECK(audience IN ('all','owner','support','assistant')), kind TEXT NOT NULL CHECK(kind IN ('document','contact','training')), payload JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 1, active BOOLEAN NOT NULL DEFAULT true, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS instructor_resource_history (resource_id BIGINT REFERENCES instructor_resources(id), revision INTEGER NOT NULL, snapshot JSONB NOT NULL, actor BIGINT REFERENCES admins(id), PRIMARY KEY(resource_id,revision));
CREATE TABLE IF NOT EXISTS instructor_training_results (resource_id BIGINT NOT NULL, revision INTEGER NOT NULL, admin_id BIGINT REFERENCES admins(id), passed BOOLEAN NOT NULL, completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(resource_id,revision,admin_id), FOREIGN KEY(resource_id,revision) REFERENCES instructor_resource_history(resource_id,revision));



CREATE TABLE IF NOT EXISTS staff_work_items(id bigserial PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('task','checklist','incident','training','announcement')), title text NOT NULL, details text NOT NULL, assignee bigint NOT NULL REFERENCES admins(id), creator bigint NOT NULL REFERENCES admins(id), priority text NOT NULL CHECK(priority IN ('normal','high','urgent')), due_date date, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted','approved','returned')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staff_work_events(id bigserial PRIMARY KEY, item_id bigint NOT NULL REFERENCES staff_work_items(id), actor bigint NOT NULL REFERENCES admins(id), action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS staff_work_assignee_idx ON staff_work_items(assignee,status);


COMMIT;

CREATE TABLE IF NOT EXISTS transaction_test_fees (
 transaction_id BIGINT PRIMARY KEY REFERENCES transactions(id),
 kind TEXT NOT NULL CHECK(kind IN ('Deposit','Withdrawal','Emergency Withdrawal')),
 gross_kobo BIGINT NOT NULL CHECK(gross_kobo>0),
 fee_kobo BIGINT NOT NULL CHECK(fee_kobo>=0 AND fee_kobo<gross_kobo),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 reversed_at TIMESTAMPTZ
);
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
BEGIN;
CREATE TABLE IF NOT EXISTS compliance_customer_risk (
 user_id BIGINT PRIMARY KEY REFERENCES users(id), risk TEXT NOT NULL CHECK(risk IN ('low','medium','high')), reason TEXT NOT NULL, actor_id BIGINT NOT NULL REFERENCES admins(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS compliance_risk_events (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id), risk TEXT NOT NULL CHECK(risk IN ('low','medium','high')), reason TEXT NOT NULL, actor_id BIGINT NOT NULL REFERENCES admins(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
COMMIT;
BEGIN;
CREATE TABLE IF NOT EXISTS compliance_payment_limits(tier TEXT NOT NULL CHECK(tier IN ('verified','unverified')),kind TEXT NOT NULL CHECK(kind IN ('deposit','withdrawal')),max_amount NUMERIC(12,2) NOT NULL CHECK(max_amount>=0),PRIMARY KEY(tier,kind));
CREATE TABLE IF NOT EXISTS compliance_payment_restrictions(user_id BIGINT PRIMARY KEY REFERENCES users(id),blocked BOOLEAN NOT NULL,reason TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS compliance_control_events(id BIGSERIAL PRIMARY KEY,actor_id BIGINT NOT NULL REFERENCES admins(id),details JSONB NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS compliance_login_limits(key TEXT PRIMARY KEY,window_start TIMESTAMPTZ NOT NULL,attempts INTEGER NOT NULL);
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS banking_partner_records(id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,stage TEXT NOT NULL CHECK(stage IN ('research','discussion','due_diligence','agreement_review','closed')),note TEXT NOT NULL,actor_id BIGINT NOT NULL REFERENCES admins(id),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
COMMIT;
