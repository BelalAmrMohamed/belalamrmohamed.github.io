-- =============================================================================
-- 20261223000200_portfolio_retire_featured_and_preview_path.sql
--
-- Compatibility retirement (plan section 8, steps 9d, 9e, 9h-partial):
--   Drops portfolio_projects.featured (status = 'featured' is the single source
--   of truth) and portfolio_component_variants.preview_path (previews live in
--   portfolio_component_files at '.preview/index.html').
--
--   portfolio_projects.image_url is intentionally retained in this step until
--   the admin editor form writes covers directly to portfolio_assets.
--
-- Rollback: supabase/rollbacks/20261223000200_rollback.sql
-- =============================================================================

drop trigger if exists portfolio_projects_sync_featured on public.portfolio_projects;
drop function if exists private.sync_portfolio_project_featured();

alter table public.portfolio_projects drop column if exists featured;
alter table public.portfolio_component_variants drop column if exists preview_path;
