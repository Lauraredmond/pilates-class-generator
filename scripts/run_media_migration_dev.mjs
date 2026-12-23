#!/usr/bin/env node
/**
 * One-off: run database/migrations/040_migrate_media_urls_to_supabase_DEV.sql
 * against the DEV project, inside a transaction. The SQL file already contains
 * BEGIN/COMMIT and creates a backup table first.
 */
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(
  readFileSync(join(ROOT, '.env.local'), 'utf8').split('\n')
    .filter(l => l.includes('=') && !l.trim().startsWith('#'))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
const conn = env.DEV_DATABASE_URL;
if (!conn) { console.error('❌ DEV_DATABASE_URL missing'); process.exit(1); }

const sql = readFileSync(join(ROOT, 'database/migrations/040_migrate_media_urls_to_supabase_DEV.sql'), 'utf8');
const client = new pg.Client({ connectionString: conn.replace(/[?&]sslmode=\w+/, ''), ssl: { rejectUnauthorized: false } });

console.log('🔗 DEV project — running media URL migration...\n');
await client.connect();
try {
  await client.query(sql);  // file wraps its own BEGIN...COMMIT
  console.log('✅ migration applied (committed)\n');

  // verify: no amazonaws left
  const checks = [
    ['movements', 'video_url'], ['preparation_scripts', 'video_url'], ['warmup_routines', 'video_url'],
    ['music_tracks', 'audio_url'],
  ];
  for (const [t, c] of checks) {
    const r = await client.query(`SELECT count(*)::int n FROM ${t} WHERE ${c} LIKE '%amazonaws%'`);
    console.log(`  ${t}.${c}: ${r.rows[0].n} amazonaws rows remaining`);
  }
  const b = await client.query(`SELECT count(*)::int n FROM _media_url_backup_20261223`);
  console.log(`  backup rows saved: ${b.rows[0].n}`);
  const sample = await client.query(`SELECT video_url FROM movements WHERE video_url LIKE '%supabase%' LIMIT 1`);
  console.log(`\n  sample new URL: ${sample.rows[0]?.video_url || '(none)'}`);
} catch (e) {
  console.error('❌ failed (transaction rolled back by error):', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
