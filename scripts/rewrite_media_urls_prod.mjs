#!/usr/bin/env node
/**
 * Rewrite PROD media URLs S3 -> Supabase via the REST API (prod service key).
 * Used instead of direct SQL because there is no prod DB connection string locally.
 *
 * Safety:
 *  - Writes a local JSON backup of every row it will change BEFORE changing it.
 *  - --dry-run shows what would change without writing.
 *  - Idempotent: only touches rows whose URL still contains amazonaws.
 *
 * Usage:
 *   node scripts/rewrite_media_urls_prod.mjs --dry-run
 *   node scripts/rewrite_media_urls_prod.mjs
 */
import pkg from '../frontend/node_modules/@supabase/supabase-js/dist/main/index.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { createClient } = pkg;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const env = Object.fromEntries(
  readFileSync(join(ROOT, '.env.local'), 'utf8').split('\n')
    .filter(l => l.includes('=') && !l.trim().startsWith('#'))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
const URL = env.PROD_SUPABASE_URL, KEY = env.PROD_SUPABASE_SERVICE_ROLE_KEY;
const BASE = `${URL}/storage/v1/object/public`;
const sb = createClient(URL, KEY, { auth: { persistSession: false } });

const S3_VIDEO = 'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/';
const S3_MUSIC = 'https://pilates-music-tracks.s3.us-east-1.amazonaws.com/';

// accented filenames were uploaded under ASCII keys
const FIX = { 'Bol%C3%A9ro.mp3': 'Bolero.mp3', 'F%C3%BCr_Elise.mp3': 'Fur_Elise.mp3' };

const VIDEO_TABLES = ['movements', 'preparation_scripts', 'warmup_routines', 'cooldown_sequences', 'closing_meditation_scripts', 'closing_homecare_advice'];

console.log(`🔗 PROD: ${URL}  ${DRY ? '(DRY RUN)' : ''}\n`);
const backup = [];
let changed = 0;

async function processTable(table, col, s3prefix, bucket) {
  const { data, error } = await sb.from(table).select(`id, ${col}`).like(col, '%amazonaws%');
  if (error) { console.error(`  ❌ ${table}: ${error.message}`); return; }
  for (const row of data) {
    let fn = row[col].replace(s3prefix, '');
    for (const [bad, good] of Object.entries(FIX)) if (fn === bad) fn = good;
    const newUrl = `${BASE}/${bucket}/${fn}`;
    backup.push({ table, id: row.id, col, old: row[col] });
    if (DRY) { console.log(`  [${table}] ${row[col].slice(-30)} -> ${bucket}/${fn}`); changed++; continue; }
    const { error: ue } = await sb.from(table).update({ [col]: newUrl }).eq('id', row.id);
    if (ue) console.error(`  ❌ ${table} id=${row.id}: ${ue.message}`);
    else changed++;
  }
  console.log(`  ${table}.${col}: ${data.length} rows`);
}

for (const t of VIDEO_TABLES) await processTable(t, 'video_url', S3_VIDEO, 'videos');
await processTable('music_tracks', 'audio_url', S3_MUSIC, 'music');

if (!DRY) {
  const f = join(ROOT, `prod_media_url_backup_${Date.now()}.json`);
  writeFileSync(f, JSON.stringify(backup, null, 2));
  console.log(`\n💾 backup written: ${f} (${backup.length} rows)`);
}
console.log(`\n--- ${DRY ? 'would change' : 'changed'}: ${changed} rows ---`);
