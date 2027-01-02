-- =============================================================================
-- 20270102000400_portfolio_import_component_video_cover.sql
--
-- Fix admin_import_component so updating an image cover (poster) only targets
-- the media_kind = 'image' row and never overwrites a video cover row
-- (media_kind = 'video', role = 'cover'). Also supports optional
-- payload->'cover_video' for atomic updates when a project id is already known.
-- Idempotent.
-- =============================================================================

create or replace function public.admin_import_component(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text := payload->>'slug';
  f jsonb := coalesce(payload->'fields', '{}'::jsonb);
  v_id uuid;
  v_type text;
  v_variant uuid;
  v jsonb;
begin
  if not private.is_portfolio_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  select id, work_type into v_id, v_type from public.portfolio_projects where slug = v_slug for update;
  if v_id is distinct from (payload->>'expected_id')::uuid then
    raise exception 'The component changed since you reviewed it. Upload the ZIP again.' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.portfolio_projects (slug, title, summary, category, project_url, github_url, work_type, status, is_published, sort_order)
    values (v_slug, payload->>'title', coalesce(f->>'summary', ''), coalesce(f->>'category', 'UI Component'),
            f->>'project_url', f->>'github_url', 'ui_component', 'active', false, (payload->>'sort_order')::integer)
    returning id into v_id;
  else
    if v_type <> 'ui_component' then
      raise exception 'That slug belongs to another item.' using errcode = 'P0001';
    end if;
    update public.portfolio_projects set
      title = coalesce(f->>'title', title),
      summary = coalesce(f->>'summary', summary),
      category = coalesce(f->>'category', category),
      project_url = coalesce(f->>'project_url', project_url),
      github_url = coalesce(f->>'github_url', github_url),
      updated_at = now()
    where id = v_id;
  end if;

  for v in select * from jsonb_array_elements(payload->'variants') loop
    insert into public.portfolio_component_variants (portfolio_project_id, format, dependencies, entry_file, build_state, updated_at)
    values (v_id, v->>'format', v->'dependencies',
            (select x->>'path' from jsonb_array_elements(v->'files') x where (x->>'is_entry')::boolean limit 1),
            'built', now())
    on conflict (portfolio_project_id, format) do update
      set dependencies = excluded.dependencies, entry_file = excluded.entry_file, build_state = excluded.build_state, updated_at = now()
    returning id into v_variant;

    -- A variant allows a single entry file, so clear the old one first.
    update public.portfolio_component_files set is_entry = false where variant_id = v_variant and is_entry;
    delete from public.portfolio_component_files
      where variant_id = v_variant and path not in (select x->>'path' from jsonb_array_elements(v->'files') x);
    insert into public.portfolio_component_files (variant_id, path, source, is_entry, sort_order, updated_at)
    select v_variant, x->>'path', x->>'source', (x->>'is_entry')::boolean, (x->>'sort_order')::integer, now()
    from jsonb_array_elements(v->'files') x
    on conflict (variant_id, path) do update
      set source = excluded.source, is_entry = excluded.is_entry, sort_order = excluded.sort_order, updated_at = now();
  end loop;

  if jsonb_typeof(payload->'cover') = 'object' then
    update public.portfolio_assets set
      media_kind = 'image', bucket = 'portfolio-images', storage_path = payload->'cover'->>'storage_path',
      external_url = null, alt_text = payload->'cover'->>'alt_text', sort_order = 0
    where id = (
      select id from public.portfolio_assets
       where portfolio_project_id = v_id and media_kind = 'image' and role = 'cover'
       order by sort_order limit 1
    );
    if not found then
      insert into public.portfolio_assets (portfolio_project_id, media_kind, role, bucket, storage_path, alt_text, sort_order)
      values (v_id, 'image', 'cover', 'portfolio-images', payload->'cover'->>'storage_path', payload->'cover'->>'alt_text', 0);
    end if;
  end if;

  if jsonb_typeof(payload->'cover_video') = 'object' then
    update public.portfolio_assets set
      media_kind = 'video', bucket = 'portfolio-videos', storage_path = payload->'cover_video'->>'storage_path',
      external_url = null, mime_type = payload->'cover_video'->>'mime_type',
      byte_size = nullif(payload->'cover_video'->>'byte_size', '')::bigint,
      alt_text = payload->'cover_video'->>'alt_text', sort_order = 0
    where id = (
      select id from public.portfolio_assets
       where portfolio_project_id = v_id and media_kind = 'video' and role = 'cover'
       order by sort_order limit 1
    );
    if not found then
      insert into public.portfolio_assets (portfolio_project_id, media_kind, role, bucket, storage_path, mime_type, byte_size, alt_text, sort_order)
      values (
        v_id, 'video', 'cover', 'portfolio-videos',
        payload->'cover_video'->>'storage_path',
        payload->'cover_video'->>'mime_type',
        nullif(payload->'cover_video'->>'byte_size', '')::bigint,
        payload->'cover_video'->>'alt_text', 0
      );
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.admin_import_component(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_import_component(jsonb) to authenticated;
