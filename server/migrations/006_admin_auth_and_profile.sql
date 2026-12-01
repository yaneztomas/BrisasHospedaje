ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS password_updated_at timestamptz;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS job_title text;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS html_body text;
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS text_body text;

CREATE INDEX IF NOT EXISTS email_logs_status_created_idx
  ON email_logs (status, created_at DESC);

CREATE INDEX IF NOT EXISTS email_logs_template_created_idx
  ON email_logs (template, created_at DESC);

CREATE INDEX IF NOT EXISTS payments_provider_status_idx
  ON payments (provider, status, created_at DESC);
