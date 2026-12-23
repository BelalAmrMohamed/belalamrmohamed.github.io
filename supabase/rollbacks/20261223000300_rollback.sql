-- Rollback for 20261223000300_portfolio_drop_image_url.sql
alter table public.portfolio_projects add column if not exists image_url text;
