-- A built preview inlines every file of a component, so it gets a higher limit than a source file.
-- Matches MAX_SOURCE_CHARS and MAX_PREVIEW_CHARS in public/js/site/component-model.js.
-- Idempotent: safe to run more than once.
alter table public.portfolio_component_files
  drop constraint if exists portfolio_component_files_source_check;

alter table public.portfolio_component_files
  add constraint portfolio_component_files_source_check
  check (char_length(source) <= case when path = '.preview/index.html' then 1000000 else 200000 end);
