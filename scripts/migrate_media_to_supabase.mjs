#!/usr/bin/env node
/**
 * One-time media migration: AWS S3 downloads -> Supabase Storage.
 *
 * Uploads:
 *   AWS-S3-Contents/pilates-movement-videos/*.mp4  -> bucket `videos`
 *   AWS-S3-Contents/pilates-music-tracks/*.mp3     -> bucket `music`
 * Filenames are preserved, so the DB URL rewrite is a pure host swap.
 *
 * Reads credentials from .env.local (gitignored). Requires the buckets to
 * already exist and be PUBLIC (create them in the Supabase dashboard first).
 *
 * Safe to re-run: existing objects are skipped (upsert=false -> skip on 409).
 *
 * Usage:
 *   node scripts/migrate_media_to_supabase.mjs --env dev             # upload to dev
 *   node scripts/migrate_media_to_supabase.mjs --env prod            # upload to prod
 *   node scripts/migrate_media_to_supabase.mjs --env dev --dry-run   # list only
 *
 * Reads DEV_* or PROD_* vars from .env.local based on --env (no ambiguity).
 */
import { createClient } from '../frontend/node_modules/@supabase/supabase-js/dist/main/index.js';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DRY = process.argv.includes('--dry-run');

// --- load .env.local (simple parser, values may contain '=') ---
function loadEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i === -1) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}
// --- require explicit --env dev|prod (no silent default to avoid wrong project) ---
const ei = process.argv.indexOf('--env');
const ENV = ei !== -1 ? process.argv[ei + 1] : null;
if (ENV !== 'dev' && ENV !== 'prod') {
  console.error('❌ Specify target: --env dev   OR   --env prod');
  process.exit(1);
}
const P = ENV.toUpperCase(); // DEV | PROD
const env = loadEnv(join(ROOT, '.env.local'));
const SUPABASE_URL = env[`${P}_SUPABASE_URL`];
const SERVICE_KEY = env[`${P}_SUPABASE_SERVICE_ROLE_KEY`];

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(`❌ Missing ${P}_SUPABASE_URL or ${P}_SUPABASE_SERVICE_ROLE_KEY in .env.local`);
  process.exit(1);
}
console.log(`🔗 Target [${ENV}]: ${SUPABASE_URL}`);
console.log(DRY ? '🔎 DRY RUN — no uploads\n' : '⬆️  Uploading\n');

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const JOBS = [
  { dir: 'AWS-S3-Contents/pilates-movement-videos', bucket: 'videos', ext: '.mp4', contentType: 'video/mp4' },
  { dir: 'AWS-S3-Contents/pilates-music-tracks',    bucket: 'music',  ext: '.mp3', contentType: 'audio/mpeg' },
];

let uploaded = 0, skipped = 0, failed = 0;

for (const job of JOBS) {
  const abs = join(ROOT, job.dir);
  if (!existsSync(abs)) { console.error(`⚠️  Missing dir: ${job.dir}`); continue; }
  const files = readdirSync(abs).filter(f => f.toLowerCase().endsWith(job.ext));
  console.log(`\n=== ${job.bucket}  (${files.length} files from ${job.dir}) ===`);

  for (const name of files) {
    if (DRY) { console.log(`   would upload: ${name}`); continue; }
    try {
      const body = readFileSync(join(abs, name));
      const { error } = await supabase.storage.from(job.bucket).upload(name, body, {
        contentType: job.contentType,
        upsert: false,
      });
      if (error) {
        if (/exists|duplicate|409/i.test(error.message)) { skipped++; console.log(`   skip (exists): ${name}`); }
        else { failed++; console.error(`   ❌ ${name}: ${error.message}`); }
      } else { uploaded++; console.log(`   ✅ ${name}`); }
    } catch (e) { failed++; console.error(`   ❌ ${name}: ${e.message}`); }
  }
}

console.log(`\n--- done --- uploaded: ${uploaded}  skipped: ${skipped}  failed: ${failed}`);
if (!DRY && failed === 0) {
  console.log(`\nPublic URL pattern:\n  ${SUPABASE_URL}/storage/v1/object/public/videos/<filename>.mp4`);
  console.log(`  ${SUPABASE_URL}/storage/v1/object/public/music/<filename>.mp3`);
}
process.exit(failed === 0 ? 0 : 1);
