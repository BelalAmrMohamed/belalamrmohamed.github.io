-- Rollback for 20261223000200_portfolio_retire_featured_and_preview_path.sql
alter table public.portfolio_projects
  add column if not exists featured boolean not null default false;
update public.portfolio_projects set featured = (status = 'featured');

alter table public.portfolio_component_variants
  add column if not exists preview_path text check (preview_path is null or (char_length(preview_path) <= 500
    and preview_path !~ '(^|/)\.\.(/|$)' and preview_path !~ '^\s*(//|[a-z]+:)'));
