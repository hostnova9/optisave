BEGIN;
CREATE TABLE IF NOT EXISTS support_tickets (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id),
 subject TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('deposit','withdrawal','allocation','kyc','other')),
 transaction_reference TEXT, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved','closed')),
 priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 assigned_to BIGINT REFERENCES admins(id), compliance_case_id BIGINT REFERENCES compliance_cases(id),
 rating SMALLINT CHECK(rating BETWEEN 1 AND 5), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS support_messages (
 id BIGSERIAL PRIMARY KEY, ticket_id BIGINT NOT NULL REFERENCES support_tickets(id),
 admin_id BIGINT REFERENCES admins(id), kind TEXT NOT NULL CHECK(kind IN ('customer','staff','event')),
 body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS support_ticket_user_idx ON support_tickets(user_id,id DESC);
CREATE INDEX IF NOT EXISTS support_message_ticket_idx ON support_messages(ticket_id,id);
COMMIT;
