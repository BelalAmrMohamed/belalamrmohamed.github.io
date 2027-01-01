-- /api/mcp-admin manages media assets with the service role. Idempotent.
-- Rollback: supabase/rollbacks/20270101000100_rollback.sql
grant select, insert, update, delete on public.portfolio_assets to service_role;
