-- =============================================================================
-- 20261223000300_portfolio_drop_image_url.sql
--
-- Final compatibility retirement step (plan section 8, step 9h):
--   Drops portfolio_projects.image_url now that every public page, the static
--   detail-page build script, and the admin dashboard read/write covers
--   exclusively through public.portfolio_assets.
--
-- Rollback: supabase/rollbacks/20261223000300_rollback.sql
-- =============================================================================

alter table public.portfolio_projects drop column if exists image_url;
