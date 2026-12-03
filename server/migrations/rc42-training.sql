BEGIN;
CREATE TABLE IF NOT EXISTS instructor_resources (
 id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, audience TEXT NOT NULL CHECK(audience IN ('all','owner','support','assistant')), kind TEXT NOT NULL CHECK(kind IN ('document','contact','training')), payload JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 1, active BOOLEAN NOT NULL DEFAULT true, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS instructor_resource_history (resource_id BIGINT REFERENCES instructor_resources(id), revision INTEGER NOT NULL, snapshot JSONB NOT NULL, actor BIGINT REFERENCES admins(id), PRIMARY KEY(resource_id,revision));
CREATE TABLE IF NOT EXISTS instructor_training_results (resource_id BIGINT NOT NULL, revision INTEGER NOT NULL, admin_id BIGINT REFERENCES admins(id), passed BOOLEAN NOT NULL, completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(resource_id,revision,admin_id), FOREIGN KEY(resource_id,revision) REFERENCES instructor_resource_history(resource_id,revision));
COMMIT;
