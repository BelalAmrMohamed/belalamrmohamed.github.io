-- =============================================================================
-- 20261223000400_portfolio_android_links.sql
--
-- Adds optional Android APK download links (full + lite) to portfolio_projects
-- and sets them on "رحلة في السيرة" (slug = 'rihlat-fi-al-sira').
--
-- Rollback: supabase/rollbacks/20261223000400_rollback.sql
-- =============================================================================

alter table public.portfolio_projects
  add column if not exists android_url text,
  add column if not exists android_lite_url text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.portfolio_projects'::regclass
      and conname = 'portfolio_projects_android_url_safe'
  ) then
    alter table public.portfolio_projects
      add constraint portfolio_projects_android_url_safe
      check (android_url is null or (char_length(android_url) <= 500 and android_url ~* '^https://'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.portfolio_projects'::regclass
      and conname = 'portfolio_projects_android_lite_url_safe'
  ) then
    alter table public.portfolio_projects
      add constraint portfolio_projects_android_lite_url_safe
      check (android_lite_url is null or (char_length(android_lite_url) <= 500 and android_lite_url ~* '^https://'));
  end if;
end $$;

update public.portfolio_projects
set
  android_url = 'https://github.com/BelalAmrMohamed/seerah/releases/download/v0.0.0/seerah-full-app.apk',
  android_lite_url = 'https://github.com/BelalAmrMohamed/seerah/releases/download/v0.0.0/seerah-lite.apk'
where slug = 'rihlat-fi-al-sira';
