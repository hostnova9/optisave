BEGIN;
CREATE TABLE IF NOT EXISTS staff_work_items(id bigserial PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('task','checklist','incident','training','announcement')), title text NOT NULL, details text NOT NULL, assignee bigint NOT NULL REFERENCES admins(id), creator bigint NOT NULL REFERENCES admins(id), priority text NOT NULL CHECK(priority IN ('normal','high','urgent')), due_date date, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted','approved','returned')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staff_work_events(id bigserial PRIMARY KEY, item_id bigint NOT NULL REFERENCES staff_work_items(id), actor bigint NOT NULL REFERENCES admins(id), action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS staff_work_assignee_idx ON staff_work_items(assignee,status);
COMMIT;
