-- =============================================================================
-- 20261224162522_grant_service_role_mcp_access.sql
--
-- Minimum server-side privileges required by /api/mcp (public read-only) and
-- /api/mcp-admin (token-authenticated admin UI component management).
-- Intentionally omits DELETE on portfolio_projects (archive-only policy).
--
-- Idempotent. Rollback: supabase/rollbacks/20261224162522_rollback.sql
-- =============================================================================

grant select, insert, update on public.portfolio_projects to service_role;
grant select, insert, update, delete on public.portfolio_component_variants to service_role;
grant select, insert, update, delete on public.portfolio_component_files to service_role;
grant select on public.portfolio_testimonials to service_role;
