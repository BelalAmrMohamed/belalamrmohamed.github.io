-- Rollback for 20261223000100_portfolio_backfill_covers_and_preview.sql
alter table public.portfolio_projects alter column work_type drop not null;

-- Remove auto-copied preview rows only if they match the entry source verbatim.
delete from public.portfolio_component_files pf
using public.portfolio_component_files ef
where pf.variant_id = ef.variant_id
  and pf.path = '.preview/index.html'
  and ef.is_entry = true
  and pf.source = ef.source;
