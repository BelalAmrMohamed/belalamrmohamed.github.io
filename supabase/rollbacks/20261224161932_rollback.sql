-- Rollback for 20261224161932_mcp_admin_tokens_and_quota.sql
drop function if exists public.admin_revoke_mcp_token(uuid);
drop function if exists public.admin_create_mcp_token(text, integer);
drop function if exists public.admin_list_mcp_tokens();
drop function if exists public.mcp_audit_log(text, text, text, text, text, jsonb);
drop function if exists public.mcp_verify_admin_token(text);
drop function if exists public.consume_mcp_public_quota(text, integer);
drop table if exists public.mcp_public_daily_usage;
drop table if exists private.mcp_admin_tokens;

-- Restore original audit entity check only if no component/mcp_token rows exist.
do $$
begin
  if not exists (
    select 1 from private.portfolio_audit_log
    where entity in ('component', 'mcp_token')
  ) then
    alter table private.portfolio_audit_log drop constraint if exists portfolio_audit_log_entity_check;
    alter table private.portfolio_audit_log
      add constraint portfolio_audit_log_entity_check
      check (entity in ('project', 'setting', 'admin'));
  end if;
end $$;
