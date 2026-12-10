CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('style', 'industry', 'surface', 'component', 'motion', 'mood', 'technique')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, kind)
);

CREATE TABLE IF NOT EXISTS refs_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  source_url text NOT NULL,
  source_name text,
  author_or_owner text,
  license_status text NOT NULL DEFAULT 'unknown' CHECK (license_status IN ('unknown', 'internal-only', 'licensed', 'public-domain', 'permission-granted', 'link-only')),
  reference_type text NOT NULL CHECK (reference_type IN ('website', 'app', 'component', 'motion', 'palette', 'poster', 'typography', 'background', 'transition', 'source-catalog')),
  product_type text,
  description text,
  why_it_works text,
  quality_status text NOT NULL DEFAULT 'candidate' CHECK (quality_status IN ('candidate', 'approved', 'rejected', 'archived')),
  quality_score integer CHECK (quality_score BETWEEN 0 AND 100),
  rubric_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  added_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  search_text tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(why_it_works, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(product_type, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(source_name, '')), 'C')
  ) STORED
);

CREATE INDEX IF NOT EXISTS refs_references_search_idx ON refs_references USING gin(search_text);
CREATE INDEX IF NOT EXISTS refs_references_status_idx ON refs_references (quality_status, quality_score DESC);
CREATE INDEX IF NOT EXISTS refs_references_type_idx ON refs_references (reference_type, product_type);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id uuid NOT NULL REFERENCES refs_references(id) ON DELETE CASCADE,
  asset_type text NOT NULL CHECK (asset_type IN ('screenshot', 'thumbnail', 'video', 'gif', 'palette-image', 'font-specimen')),
  storage_path text NOT NULL,
  width integer,
  height integer,
  duration_ms integer,
  license_status text NOT NULL DEFAULT 'unknown' CHECK (license_status IN ('unknown', 'internal-only', 'licensed', 'public-domain', 'permission-granted', 'link-only')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assets_reference_idx ON assets (reference_id);

CREATE TABLE IF NOT EXISTS color_palettes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id uuid REFERENCES refs_references(id) ON DELETE SET NULL,
  name text NOT NULL,
  colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  mood text,
  usage_notes text,
  quality_score integer CHECK (quality_score BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS typography_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id uuid REFERENCES refs_references(id) ON DELETE SET NULL,
  display_font text,
  body_font text,
  mono_font text,
  type_scale jsonb NOT NULL DEFAULT '{}'::jsonb,
  usage_notes text,
  quality_score integer CHECK (quality_score BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  category text NOT NULL,
  description text NOT NULL,
  when_to_use text,
  implementation_notes text,
  do_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  dont_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_score integer CHECK (quality_score BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patterns_category_idx ON patterns (category, quality_score DESC);

CREATE TABLE IF NOT EXISTS reference_patterns (
  reference_id uuid NOT NULL REFERENCES refs_references(id) ON DELETE CASCADE,
  pattern_id uuid NOT NULL REFERENCES patterns(id) ON DELETE CASCADE,
  PRIMARY KEY (reference_id, pattern_id)
);

CREATE TABLE IF NOT EXISTS reference_tags (
  reference_id uuid NOT NULL REFERENCES refs_references(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (reference_id, tag_id)
);

CREATE TABLE IF NOT EXISTS critiques (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  input_type text NOT NULL,
  input_reference text,
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  feedback jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS refs_references_touch_updated_at ON refs_references;
CREATE TRIGGER refs_references_touch_updated_at
BEFORE UPDATE ON refs_references
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS patterns_touch_updated_at ON patterns;
CREATE TRIGGER patterns_touch_updated_at
BEFORE UPDATE ON patterns
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
