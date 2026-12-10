import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, pool } from '../src/db.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const migrationDirCandidates = [
  path.resolve(scriptDir, '../db/migrations'),
  path.resolve(scriptDir, '../../db/migrations')
];
const foundMigrationsDir = migrationDirCandidates.find((candidate) => existsSync(candidate));
if (!foundMigrationsDir) {
  throw new Error(`Could not find db/migrations; checked ${migrationDirCandidates.join(', ')}`);
}
const migrationsDir: string = foundMigrationsDir;

async function migrate() {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();

  for (const file of files) {
    const id = file;
    const existing = await pool.query('SELECT 1 FROM schema_migrations WHERE id = $1', [id]).catch(() => null);
    if (existing?.rowCount) continue;

    const sql = await readFile(path.join(migrationsDir, file), 'utf8');
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
      await pool.query('COMMIT');
      console.log(`applied ${file}`);
    } catch (error) {
      await pool.query('ROLLBACK');
      throw error;
    }
  }
}

migrate()
  .then(async () => {
    await closeDb();
  })
  .catch(async (error) => {
    console.error(error);
    await closeDb();
    process.exit(1);
  });
