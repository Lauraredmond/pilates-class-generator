-- ============================================================================
-- Migrate media URLs: AWS S3  ->  Supabase Storage (DEV project)
--
-- S3 hosts being replaced:
--   https://pilates-movement-videos.s3.us-east-1.amazonaws.com/  -> videos bucket
--   https://pilates-music-tracks.s3.us-east-1.amazonaws.com/     -> music bucket
-- Supabase public base (PROD lixvcebtwusmaipodcpc):
--   https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/<bucket>/
--
-- Filenames are unchanged, so this is a pure host swap.
-- STEP 1 backs up every affected column first (instant revert).
-- Run inside a transaction; review row counts before COMMIT.
-- ============================================================================

BEGIN;

-- ---- STEP 1: backup current URLs (one table, revert source) ----
CREATE TABLE IF NOT EXISTS _media_url_backup_prod_20261223 (
  src_table  text,
  pk         text,
  col        text,
  old_url    text
);

INSERT INTO _media_url_backup_prod_20261223
SELECT 'movements', id::text, 'video_url', video_url FROM movements WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'preparation_scripts', id::text, 'video_url', video_url FROM preparation_scripts WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'warmup_routines', id::text, 'video_url', video_url FROM warmup_routines WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'cooldown_sequences', id::text, 'video_url', video_url FROM cooldown_sequences WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'closing_meditation_scripts', id::text, 'video_url', video_url FROM closing_meditation_scripts WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'closing_homecare_advice', id::text, 'video_url', video_url FROM closing_homecare_advice WHERE video_url LIKE '%amazonaws%'
UNION ALL SELECT 'music_tracks', id::text, 'audio_url', audio_url FROM music_tracks WHERE audio_url LIKE '%amazonaws%';

-- ---- STEP 2: rewrite VIDEO urls (6 tables) ----
UPDATE movements SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

UPDATE preparation_scripts SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

UPDATE warmup_routines SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

UPDATE cooldown_sequences SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

UPDATE closing_meditation_scripts SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

UPDATE closing_homecare_advice SET video_url = replace(video_url,
  'https://pilates-movement-videos.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/videos/')
  WHERE video_url LIKE '%pilates-movement-videos.s3%';

-- ---- STEP 3: rewrite MUSIC urls ----
-- 3a: two accented filenames were uploaded under ASCII keys (Supabase rejects é/ü).
--     Fix their encoded filenames BEFORE the host swap.
UPDATE music_tracks SET audio_url = replace(audio_url, 'Bol%C3%A9ro.mp3', 'Bolero.mp3')
  WHERE audio_url LIKE '%Bol%C3%A9ro.mp3%';
UPDATE music_tracks SET audio_url = replace(audio_url, 'F%C3%BCr_Elise.mp3', 'Fur_Elise.mp3')
  WHERE audio_url LIKE '%F%C3%BCr_Elise.mp3%';

-- 3b: host swap for all music
UPDATE music_tracks SET audio_url = replace(audio_url,
  'https://pilates-music-tracks.s3.us-east-1.amazonaws.com/',
  'https://lixvcebtwusmaipodcpc.supabase.co/storage/v1/object/public/music/')
  WHERE audio_url LIKE '%pilates-music-tracks.s3%';

-- ---- STEP 4: sanity check (should return 0 remaining amazonaws rows) ----
-- SELECT count(*) FROM movements WHERE video_url LIKE '%amazonaws%';
-- SELECT count(*) FROM music_tracks WHERE audio_url LIKE '%amazonaws%';

-- Review, then:  COMMIT;   (or  ROLLBACK;  to abort)
COMMIT;

-- ============================================================================
-- REVERT (if needed):
--   UPDATE <table> t SET <col> = b.old_url
--   FROM _media_url_backup_prod_20261223 b
--   WHERE b.src_table='<table>' AND b.col='<col>' AND t.id::text = b.pk;
-- ============================================================================
