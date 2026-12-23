-- =============================================================================
-- 20261223000100_portfolio_backfill_covers_and_preview.sql
--
-- Compatibility retirement (plan section 8, steps 9b, 9e-data, 9g):
--   1. Backfill every non-null portfolio_projects.image_url into
--      public.portfolio_assets as a cover image (idempotent).
--      - Bucket URLs -> bucket = 'portfolio-images', storage_path = path
--      - Absolute https:// URLs -> external_url
--      - Site-relative paths -> https://belal-amr.vercel.app/<path>
--   2. Copy the Sign-in page component's self-contained index.html into a
--      .preview/index.html file row so preview_path can be retired safely.
--   3. Make portfolio_projects.work_type NOT NULL (all rows are classified).
--
-- Idempotent. Rollback: supabase/rollbacks/20261223000100_rollback.sql
-- =============================================================================

-- 1. Backfill covers into portfolio_assets (skip projects that already have one)
insert into public.portfolio_assets (
  portfolio_project_id,
  media_kind,
  role,
  bucket,
  storage_path,
  external_url,
  alt_text,
  caption,
  sort_order
)
select
  p.id,
  'image',
  'cover',
  case
    when p.image_url ~ '^https://nynmgudfpgyrjcolnewg\.supabase\.co/storage/v1/object/public/portfolio-images/'
      then 'portfolio-images'
    else null
  end,
  case
    when p.image_url ~ '^https://nynmgudfpgyrjcolnewg\.supabase\.co/storage/v1/object/public/portfolio-images/'
      then regexp_replace(
        p.image_url,
        '^https://nynmgudfpgyrjcolnewg\.supabase\.co/storage/v1/object/public/portfolio-images/',
        ''
      )
    else null
  end,
  case
    when p.image_url ~ '^https://nynmgudfpgyrjcolnewg\.supabase\.co/storage/v1/object/public/portfolio-images/'
      then null
    when p.image_url ~* '^https://'
      then p.image_url
    else 'https://belal-amr.vercel.app/' || ltrim(p.image_url, '/')
  end,
  coalesce(p.title, ''),
  '',
  0
from public.portfolio_projects p
where p.image_url is not null
  and btrim(p.image_url) <> ''
  and not exists (
    select 1
    from public.portfolio_assets a
    where a.portfolio_project_id = p.id
      and a.media_kind = 'image'
      and a.role = 'cover'
  );

-- 2. Ensure every variant with preview_path has a .preview/index.html file row
--    (for Sign-in page, its index.html entry is already a complete self-contained preview)
insert into public.portfolio_component_files (
  variant_id,
  path,
  source,
  is_entry,
  sort_order
)
select
  v.id,
  '.preview/index.html',
  f.source,
  false,
  999
from public.portfolio_component_variants v
join public.portfolio_component_files f
  on f.variant_id = v.id and f.is_entry = true
where v.preview_path is not null
  and not exists (
    select 1
    from public.portfolio_component_files pf
    where pf.variant_id = v.id
      and pf.path = '.preview/index.html'
  );

-- 3. Make work_type NOT NULL (guard with explicit assertion)
do $$
begin
  if exists (select 1 from public.portfolio_projects where work_type is null) then
    raise exception 'Cannot set work_type NOT NULL: unclassified rows still exist.';
  end if;
  alter table public.portfolio_projects alter column work_type set not null;
end $$;
