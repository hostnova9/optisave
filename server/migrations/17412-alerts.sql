CREATE TABLE IF NOT EXISTS support_alert_reads (
 admin_id BIGINT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
 message_id BIGINT NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
 PRIMARY KEY(admin_id,message_id)
);
