-- =============================================================================
-- 20270102000300_portfolio_videos_allow_webm.sql
--
-- Allow WebM alongside MP4 in the portfolio-videos bucket so project cover
-- loops can use either MP4 or WebM. Existing limits (50 MB, admin-only writes)
-- and policies are unchanged.
-- =============================================================================

update storage.buckets
   set allowed_mime_types = array['video/mp4', 'video/webm']
 where id = 'portfolio-videos';
