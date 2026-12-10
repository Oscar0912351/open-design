ALTER TABLE assets
ADD COLUMN IF NOT EXISTS mime_type text NOT NULL DEFAULT 'image/avif';

CREATE INDEX IF NOT EXISTS assets_type_idx ON assets (asset_type);
