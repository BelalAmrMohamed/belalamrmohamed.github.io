// Creates or updates a UI component from one ZIP file. New components start as drafts.
import { client, run } from './api.js';
import { confirmDialog } from './ui.js';
import { buildPreview } from './component-build.js';
import { readZip, planComponent } from './component-zip.js';
import { uploadProjectImage } from './images.js';
import { PREVIEW_FILE, blockedScriptSources } from '../site/component-model.js';

const TABLE = 'portfolio_projects';

// Returns a message for the user, or null when they cancel.
export async function importComponentZip(file, { sortOrder }) {
  const plan = planComponent(await readZip(await file.arrayBuffer()), file.name);
  const [existing] = await run(() => client.from(TABLE).select('id, work_type, is_published').eq('slug', plan.slug));
  if (existing && existing.work_type !== 'ui_component') throw new Error(`The slug "${plan.slug}" belongs to another item.`);
  if (existing && !(await confirmDialog({
    title: `Update ${plan.slug}?`,
    message: `Its files are replaced by the ZIP's.${existing.is_published ? ' It is published, so the change is public immediately.' : ''}`,
    confirmLabel: 'Update', danger: true,
  }))) return null;

  // Build every preview before writing anything.
  for (const v of plan.variants) {
    if (v.preview) {
      const blocked = blockedScriptSources(v.preview);
      if (blocked.length) throw new Error(`preview.html loads blocked scripts: ${blocked.join(', ')}`);
    } else {
      v.preview = await buildPreview(v.format, v.files, '', v.demo ? { demo: v.demo } : {});
    }
  }

  let id = existing?.id;
  if (existing) {
    await run(() => client.from(TABLE).update({ ...plan.fields, updated_at: new Date().toISOString() }).eq('id', id).select('id'));
  } else {
    const row = await run(() => client.from(TABLE).insert({
      summary: '', category: 'UI Component', ...plan.fields, title: plan.title, slug: plan.slug,
      work_type: 'ui_component', status: 'active', is_published: false, sort_order: sortOrder,
    }).select('id').single());
    id = row.id;
  }

  for (const v of plan.variants) {
    const variant = await run(() => client.from('portfolio_component_variants').upsert({
      portfolio_project_id: id, format: v.format, dependencies: v.dependencies,
      entry_file: v.files[0].path, build_state: 'built', updated_at: new Date().toISOString(),
    }, { onConflict: 'portfolio_project_id,format' }).select('id').single());
    const old = await run(() => client.from('portfolio_component_files').select('id, path').eq('variant_id', variant.id));
    const rows = [...v.files.map((f, i) => ({ ...f, sort_order: i })), { path: PREVIEW_FILE, source: v.preview, is_entry: false, sort_order: 999 }];
    // Removals first for the old entry only: a variant allows a single entry file.
    await run(() => client.from('portfolio_component_files').update({ is_entry: false }).eq('variant_id', variant.id));
    for (const f of rows) {
      const values = { ...f, variant_id: variant.id, updated_at: new Date().toISOString() };
      const match = old.find((o) => o.path === f.path);
      if (match) await run(() => client.from('portfolio_component_files').update(values).eq('id', match.id).select('id'));
      else await run(() => client.from('portfolio_component_files').insert(values).select('id'));
    }
    const stale = old.filter((o) => !rows.some((f) => f.path === o.path)).map((o) => o.id);
    if (stale.length) await run(() => client.from('portfolio_component_files').delete().in('id', stale).select('id'));
  }

  if (plan.cover) {
    const image = new File([plan.cover.bytes], plan.cover.name, { type: plan.cover.type });
    const uploaded = await uploadProjectImage(image);
    const values = {
      portfolio_project_id: id, media_kind: 'image', role: 'cover', bucket: 'portfolio-images',
      storage_path: uploaded.path, external_url: null, alt_text: plan.title.slice(0, 300), sort_order: 0,
    };
    const covers = await run(() => client.from('portfolio_assets').select('id').eq('portfolio_project_id', id).eq('role', 'cover'));
    if (covers.length) await run(() => client.from('portfolio_assets').update(values).eq('id', covers[0].id).select('id'));
    else await run(() => client.from('portfolio_assets').insert(values).select('id'));
  }

  if (existing?.is_published) {
    const { data } = await client.auth.getSession();
    fetch('/api/deploy/rebuild', { method: 'POST', headers: { authorization: `Bearer ${data?.session?.access_token || ''}` } }).catch(() => {});
  }
  return existing ? `Updated ${plan.slug}.` : `Added ${plan.slug} as a draft.`;
}
