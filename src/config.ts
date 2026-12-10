import 'dotenv/config';

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://open_design:open_design@localhost:5435/open_design',
  apiKey: process.env.OPEN_DESIGN_API_KEY,
  host: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 8787),
  assetDir: process.env.ASSET_DIR ?? './assets'
};
