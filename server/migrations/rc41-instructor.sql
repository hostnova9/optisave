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
COMMIT;
