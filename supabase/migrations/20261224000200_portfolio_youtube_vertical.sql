-- Orientation of imported YouTube videos, filled by the sync job (api/youtube/_youtube.js).
-- Idempotent. Rollback: supabase/rollbacks/20261224000200_rollback.sql
alter table public.youtube_videos add column if not exists is_vertical boolean not null default false;
