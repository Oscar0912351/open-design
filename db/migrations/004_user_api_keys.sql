CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  last_used_at timestamptz,
  central_user_id text NOT NULL,
  central_username text,
  central_email text,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS api_keys_central_user_idx ON api_keys (central_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS api_keys_active_idx ON api_keys (revoked_at) WHERE revoked_at IS NULL;

ALTER TABLE api_requests
ADD COLUMN IF NOT EXISTS actor_type text NOT NULL DEFAULT 'unknown',
ADD COLUMN IF NOT EXISTS actor_id text;
