export interface PublicStats {
  approved_references: number;
  assets: number;
  palettes: number;
  typography_sets: number;
  patterns: number;
  average_quality: number | null;
}

export interface PaletteColor {
  hex?: string;
  role?: string;
}

export interface PublicReferencePalette {
  name: string;
  colors: PaletteColor[] | unknown;
  mood: string | null;
  quality_score: number | null;
}

export interface PublicReference {
  id: string;
  title: string;
  source_url: string;
  source_name: string | null;
  reference_type: string;
  product_type: string | null;
  description: string | null;
  why_it_works: string | null;
  quality_score: number | null;
  tags: Array<{ name: string; kind: string }>;
  patterns: Array<{ name: string; category: string }>;
  palette: PublicReferencePalette | null;
  typography: { display_font: string | null; body_font: string | null; mono_font: string | null } | null;
  image_url: string | null;
}

export interface CentralUser {
  id: string;
  email: string;
  username: string;
  isAdmin: boolean;
}

export type SessionResponse =
  | { authenticated: true; kind: 'central_user'; user: CentralUser }
  | { authenticated: true; kind: 'api_key'; key_id: string; username: string | null }
  | { authenticated: true; kind: 'service' };

export interface AuthConfig {
  central_origin: string;
  central_app_id: string;
  central_client_id: string;
  oauth_providers: string[];
}

export interface ApiKeyRow {
  id: string;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  name: string;
  prefix: string;
}

export interface ConsoleStats {
  requests_24h: number;
  clients_24h: Record<string, number>;
  avg_ms_24h: number | null;
  p95_ms_24h: number | null;
}

export interface RequestRow {
  id: string;
  created_at: string;
  method: string;
  path: string;
  status_code: number;
  duration_ms: number;
  user_agent: string | null;
  client_kind: string;
  actor_type: string | null;
  actor_id: string | null;
}

export interface ReferenceAsset {
  id: string;
  asset_type: string;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  license_status: string;
  url: string;
}

export interface ConsoleReference {
  id: string;
  title: string;
  source_url: string;
  source_name: string | null;
  reference_type: string;
  product_type: string | null;
  description: string | null;
  why_it_works: string | null;
  quality_score: number | null;
  tags: Array<{ name: string; kind: string }>;
  patterns: Array<{ name: string; category: string; description?: string }>;
  assets: ReferenceAsset[];
  color_palettes: Array<{ name: string; colors: PaletteColor[] | unknown; mood: string | null }>;
  typography_sets: Array<{ display_font: string | null; body_font: string | null; mono_font: string | null }>;
}

export function paletteHexes(colors: unknown): string[] {
  if (!Array.isArray(colors)) return [];
  return colors
    .map((color) => (typeof color === 'object' && color !== null ? (color as PaletteColor).hex : undefined))
    .filter((hex): hex is string => Boolean(hex));
}
