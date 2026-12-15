-- Inferred from users.useMoremi access in source, not present in uploaded dump.
-- Review against your actual schema before applying.
ALTER TABLE users ADD COLUMN IF NOT EXISTS "useMoremi" boolean DEFAULT true;
