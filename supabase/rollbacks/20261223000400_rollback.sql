-- Rollback for 20261223000400_portfolio_android_links.sql
alter table public.portfolio_projects
  drop constraint if exists portfolio_projects_android_url_safe,
  drop constraint if exists portfolio_projects_android_lite_url_safe,
  drop column if exists android_url,
  drop column if exists android_lite_url;
