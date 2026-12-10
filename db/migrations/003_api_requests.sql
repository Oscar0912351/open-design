CREATE TABLE IF NOT EXISTS api_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  method text NOT NULL,
  path text NOT NULL,
  status_code integer NOT NULL,
  duration_ms integer NOT NULL DEFAULT 0,
  user_agent text,
  client_kind text NOT NULL DEFAULT 'api'
);

CREATE INDEX IF NOT EXISTS api_requests_created_at_idx ON api_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS api_requests_path_idx ON api_requests (path);
