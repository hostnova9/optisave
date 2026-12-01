CREATE TABLE IF NOT EXISTS opti_ai_settings(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT true);
INSERT INTO opti_ai_settings(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS opti_ai_usage(day date NOT NULL,user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,calls integer NOT NULL DEFAULT 0,PRIMARY KEY(day,user_id));
