import 'dotenv/config';

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://open_design:open_design@localhost:5435/open_design',
  apiKey: process.env.OPEN_DESIGN_API_KEY,
  host: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 8787),
  assetDir: process.env.ASSET_DIR ?? './assets',
  centralOrigin: (process.env.OSSI_CENTRAL_ORIGIN ?? 'https://ossidev.dk').replace(/\/$/, ''),
  centralApiUrl: (process.env.OSSI_CENTRAL_API_URL ?? 'https://ossidev.dk/api').replace(/\/$/, ''),
  centralAppId: process.env.OSSI_CENTRAL_APP_ID ?? 'open-design',
  centralClientId: process.env.OSSI_CENTRAL_CLIENT_ID ?? 'ossi-opendesign',
  centralRequireAdmin: process.env.OPEN_DESIGN_CENTRAL_REQUIRE_ADMIN !== 'false',
  allowedCentralUserIds: (process.env.OPEN_DESIGN_ALLOWED_USER_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean)
};
