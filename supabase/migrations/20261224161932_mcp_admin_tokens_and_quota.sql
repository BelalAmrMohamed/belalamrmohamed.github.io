-- =============================================================================
-- 20261224161932_mcp_admin_tokens_and_quota.sql
--
-- Supports the stateless Streamable HTTP MCP endpoints (/api/mcp and /api/mcp-admin):
--   1. Extends private.portfolio_audit_log entity check to include 'component' and 'mcp_token'.
--   2. private.mcp_admin_tokens     hashed (SHA-256) revocable admin bearer tokens
--   3. public.mcp_public_daily_usage per-IP daily quota for public /api/mcp
--   4. Service-role RPCs: consume_mcp_public_quota, mcp_verify_admin_token, mcp_audit_log
--   5. Admin-only RPCs:   admin_list_mcp_tokens, admin_create_mcp_token, admin_revoke_mcp_token
--
-- Idempotent. Rollback: supabase/rollbacks/20261224161932_rollback.sql
-- =============================================================================

-- ---- 1. Audit log entity constraint -----------------------------------------
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'private.portfolio_audit_log'::regclass
      and conname = 'portfolio_audit_log_entity_check'
  ) then
    alter table private.portfolio_audit_log drop constraint portfolio_audit_log_entity_check;
  end if;

  alter table private.portfolio_audit_log
    add constraint portfolio_audit_log_entity_check
    check (entity in ('project', 'setting', 'admin', 'component', 'mcp_token'));
end $$;

-- ---- 2. Hashed revocable admin MCP tokens (private schema) ------------------
create table if not exists private.mcp_admin_tokens (
  id            uuid primary key default gen_random_uuid(),
  label         text not null check (pg_catalog.char_length(pg_catalog.btrim(label)) between 1 and 80),
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix  text not null check (pg_catalog.char_length(token_prefix) between 4 and 24),
  created_by    text,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz,
  last_used_at  timestamptz,
  revoked_at    timestamptz
);

create index if not exists mcp_admin_tokens_active_idx
  on private.mcp_admin_tokens (created_at desc)
  where revoked_at is null;

alter table private.mcp_admin_tokens enable row level security; -- deny by default
revoke all on private.mcp_admin_tokens from public, anon, authenticated, service_role;

-- ---- 3. Public MCP daily quota table ----------------------------------------
create table if not exists public.mcp_public_daily_usage (
  usage_date    date not null,
  subject_hash  text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (usage_date, subject_hash)
);

alter table public.mcp_public_daily_usage enable row level security;
revoke all on public.mcp_public_daily_usage from public, anon, authenticated;
grant all on public.mcp_public_daily_usage to service_role;

-- ---- 4. Service-role RPCs ---------------------------------------------------
create or replace function public.consume_mcp_public_quota(
  p_ip_hash text,
  p_ip_limit integer default 300
)
returns table (allowed boolean, ip_usage integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usage_date date := (now() at time zone 'utc')::date;
  v_lock bigint;
begin
  if p_ip_hash !~ '^[0-9a-f]{64}$' or p_ip_limit < 1 then
    raise exception 'Invalid MCP quota parameters';
  end if;

  v_lock := pg_catalog.hashtextextended(
    'mcp:ip:' || v_usage_date::text || ':' || p_ip_hash,
    0
  );
  perform pg_catalog.pg_advisory_xact_lock(v_lock);

  insert into public.mcp_public_daily_usage (usage_date, subject_hash)
  values (v_usage_date, p_ip_hash)
  on conflict (usage_date, subject_hash) do nothing;

  select request_count into ip_usage
  from public.mcp_public_daily_usage
  where usage_date = v_usage_date
    and subject_hash = p_ip_hash;

  if ip_usage >= p_ip_limit then
    allowed := false;
    return next;
    return;
  end if;

  update public.mcp_public_daily_usage
  set request_count = request_count + 1
  where usage_date = v_usage_date
    and subject_hash = p_ip_hash
  returning request_count into ip_usage;

  allowed := true;
  return next;
end;
$$;

create or replace function public.mcp_verify_admin_token(p_token_hash text)
returns table (token_id uuid, label text, created_by text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row private.mcp_admin_tokens%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select * into v_row
  from private.mcp_admin_tokens t
  where t.token_hash = p_token_hash
    and t.revoked_at is null
    and (t.expires_at is null or t.expires_at > now());

  if not found then
    return;
  end if;

  update private.mcp_admin_tokens
  set last_used_at = now()
  where id = v_row.id;

  token_id := v_row.id;
  label := v_row.label;
  created_by := v_row.created_by;
  return next;
end;
$$;

create or replace function public.mcp_audit_log(
  p_actor_email text,
  p_action text,
  p_entity text,
  p_entity_id text,
  p_entity_label text,
  p_changes jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_action not in ('insert', 'update', 'delete', 'reorder', 'add_admin', 'remove_admin') then
    raise exception 'Invalid audit action';
  end if;
  if p_entity not in ('project', 'setting', 'admin', 'component', 'mcp_token') then
    raise exception 'Invalid audit entity';
  end if;

  insert into private.portfolio_audit_log
    (actor_id, actor_email, action, entity, entity_id, entity_label, changes)
  values (
    null,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_actor_email, 'mcp')), 160), ''),
    p_action,
    p_entity,
    p_entity_id,
    p_entity_label,
    p_changes
  );
end;
$$;

revoke all on function public.consume_mcp_public_quota(text, integer) from public, anon, authenticated, service_role;
revoke all on function public.mcp_verify_admin_token(text) from public, anon, authenticated, service_role;
revoke all on function public.mcp_audit_log(text, text, text, text, text, jsonb) from public, anon, authenticated, service_role;

grant execute on function public.consume_mcp_public_quota(text, integer) to service_role;
grant execute on function public.mcp_verify_admin_token(text) to service_role;
grant execute on function public.mcp_audit_log(text, text, text, text, text, jsonb) to service_role;

-- ---- 5. Admin-only token management RPCs ------------------------------------
create or replace function public.admin_list_mcp_tokens()
returns table (
  id           uuid,
  label        text,
  token_prefix text,
  created_by   text,
  created_at   timestamptz,
  expires_at   timestamptz,
  last_used_at timestamptz,
  revoked_at   timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_portfolio_admin()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  return query
    select t.id, t.label, t.token_prefix, t.created_by,
           t.created_at, t.expires_at, t.last_used_at, t.revoked_at
    from private.mcp_admin_tokens t
    order by (t.revoked_at is not null), t.created_at desc
    limit 100;
end;
$$;

create or replace function public.admin_create_mcp_token(
  p_label text,
  p_expires_days integer default 90
)
returns table (
  id           uuid,
  label        text,
  token_prefix text,
  token        text,
  expires_at   timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label      text := pg_catalog.btrim(coalesce(p_label, ''));
  v_me         text := nullif(pg_catalog.lower(coalesce((select auth.jwt()) ->> 'email', '')), '');
  v_raw        text;
  v_token      text;
  v_hash       text;
  v_prefix     text;
  v_expires_at timestamptz;
  v_id         uuid;
begin
  if not (select private.is_portfolio_admin()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if pg_catalog.char_length(v_label) < 1 or pg_catalog.char_length(v_label) > 80 then
    raise exception 'Label must be between 1 and 80 characters.';
  end if;

  if p_expires_days is not null then
    if p_expires_days < 1 or p_expires_days > 365 then
      raise exception 'Expiry must be between 1 and 365 days (or blank for no expiry).';
    end if;
    v_expires_at := now() + pg_catalog.make_interval(days => p_expires_days);
  end if;

  v_raw := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_token := 'bam_mcp_' || v_raw;
  v_hash := pg_catalog.encode(extensions.digest(v_token, 'sha256'), 'hex');
  v_prefix := pg_catalog.left(v_token, 14) || '…';

  insert into private.mcp_admin_tokens (label, token_hash, token_prefix, created_by, expires_at)
  values (v_label, v_hash, v_prefix, v_me, v_expires_at)
  returning private.mcp_admin_tokens.id into v_id;

  perform private.audit_write(
    'insert',
    'mcp_token',
    v_id::text,
    v_label,
    pg_catalog.jsonb_build_object('token_prefix', v_prefix, 'expires_at', v_expires_at)
  );

  return query select v_id, v_label, v_prefix, v_token, v_expires_at;
end;
$$;

create or replace function public.admin_revoke_mcp_token(p_id uuid)
returns table (id uuid, revoked boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
begin
  if not (select private.is_portfolio_admin()) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  update private.mcp_admin_tokens
  set revoked_at = now()
  where private.mcp_admin_tokens.id = p_id
    and private.mcp_admin_tokens.revoked_at is null
  returning private.mcp_admin_tokens.label into v_label;

  if not found then
    return query select p_id, false;
    return;
  end if;

  perform private.audit_write(
    'update',
    'mcp_token',
    p_id::text,
    v_label,
    pg_catalog.jsonb_build_object('revoked', pg_catalog.jsonb_build_object('from', false, 'to', true))
  );

  return query select p_id, true;
end;
$$;

revoke all on function public.admin_list_mcp_tokens() from public, anon, authenticated, service_role;
revoke all on function public.admin_create_mcp_token(text, integer) from public, anon, authenticated, service_role;
revoke all on function public.admin_revoke_mcp_token(uuid) from public, anon, authenticated, service_role;

grant execute on function public.admin_list_mcp_tokens() to authenticated;
grant execute on function public.admin_create_mcp_token(text, integer) to authenticated;
grant execute on function public.admin_revoke_mcp_token(uuid) to authenticated;
