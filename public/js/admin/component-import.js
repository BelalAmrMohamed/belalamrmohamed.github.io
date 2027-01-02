// Creates or updates a UI component from one ZIP file. New components start as drafts.
// Everything is checked and previewed first; the database write is one transaction.
import { client, run } from './api.js';
import { buildPreview } from './component-build.js';
import { readZip, planComponent, diffUpload } from './component-zip.js';
import { openUploadDialog } from './component-upload-dialog.js';
import { uploadProjectImage, uploadCoverVideo, removeAssetObjects } from './images.js';
import { extractVideoPoster } from './video-poster.js';
import { PREVIEW_FILE, blockedScriptSources, isGeneratedPreview } from '../site/component-model.js';

const TABLE = 'portfolio_projects';
let busy = false;

async function loadExisting(slug) {
  const [project] = await run(() => client.from(TABLE).select('id, work_type, is_published, title').eq('slug', slug));
  if (!project) return { project: null, variants: [] };
  if (project.work_type !== 'ui_component') throw new Error(`The slug "${slug}" belongs to another item.`);
  const variants = await run(() => client.from('portfolio_component_variants').select('id, format').eq('portfolio_project_id', project.id));
  for (const v of variants) v.files = await run(() => client.from('portfolio_component_files').select('path, source').eq('variant_id', v.id));
  return { project, variants };
}

async function saveCoverVideoAsset(projectId, file, title) {
  const existing = await run(() => client.from('portfolio_assets')
    .select('id, bucket, storage_path')
    .eq('portfolio_project_id', projectId)
    .eq('media_kind', 'video')
    .eq('role', 'cover'));
  const uploaded = await uploadCoverVideo(file, projectId);
  const row = {
    portfolio_project_id: projectId,
    media_kind: 'video',
    role: 'cover',
    bucket: uploaded.bucket,
    storage_path: uploaded.path,
    external_url: null,
    mime_type: file.type,
    byte_size: file.size,
    alt_text: title.slice(0, 300),
    sort_order: 0,
  };
  if (existing?.length) {
    await run(() => client.from('portfolio_assets').update(row).eq('id', existing[0].id));
    await removeAssetObjects(existing.filter((r) => r.bucket && r.storage_path));
  } else {
    await run(() => client.from('portfolio_assets').insert(row));
  }
}

// Returns a message for the user, or null when they cancel or it fails (the dialog shows why).
export async function importComponentZip(file, { sortOrder }) {
  if (busy) return null;
  busy = true;
  const ui = openUploadDialog(file);
  let unsure = false; // true when the save was sent but no answer came back
  try {
    ui.step('read');
    const plan = planComponent(await readZip(await file.arrayBuffer()), file.name);

    ui.step('compare');
    const { project, variants } = await loadExisting(plan.slug);
    const diff = diffUpload(plan, variants);

    ui.step('preview');
    const warnings = [];
    for (const v of plan.variants) {
      const stored = variants.find((e) => e.format === v.format)?.files.find((f) => f.path === PREVIEW_FILE)?.source || '';
      if (v.preview) {
        const blocked = blockedScriptSources(v.preview);
        if (blocked.length) throw new Error(`preview.html loads blocked scripts: ${blocked.join(', ')}`);
      } else {
        if (stored && !isGeneratedPreview(stored)) warnings.push('Your hand-written preview will be replaced by a generated one.');
        // The stored preview remembers its demo, so a ZIP without demo.tsx keeps it.
        v.preview = await buildPreview(v.format, v.files, stored, v.demo ? { demo: v.demo } : {});
      }
    }

    if (!(await ui.review({ plan, project, diff, warnings }))) return null;

    ui.step('cover');
    let cover = null;
    const videoFile = plan.coverVideo
      ? new File([plan.coverVideo.bytes], plan.coverVideo.name, { type: plan.coverVideo.type })
      : null;
    if (plan.cover) {
      const uploaded = await uploadProjectImage(new File([plan.cover.bytes], plan.cover.name, { type: plan.cover.type }));
      cover = { storage_path: uploaded.path, alt_text: plan.title.slice(0, 300) };
    } else if (videoFile) {
      const posterFile = await extractVideoPoster(videoFile);
      const uploaded = await uploadProjectImage(posterFile);
      cover = { storage_path: uploaded.path, alt_text: plan.title.slice(0, 300) };
    }

    ui.step('save');
    const { data: savedId, error } = await client.rpc('admin_import_component', {
      payload: {
        slug: plan.slug, expected_id: project?.id || null, title: plan.title, fields: plan.fields, sort_order: sortOrder, cover,
        variants: plan.variants.map((v) => ({
          format: v.format,
          dependencies: v.dependencies,
          files: [...v.files.map((f, i) => ({ ...f, sort_order: i })), { path: PREVIEW_FILE, source: v.preview, is_entry: false, sort_order: 999 }],
        })),
      },
    });
    if (error) {
      unsure = !error.code;
      // A database error code means nothing was saved, so the new image is unused.
      if (cover && error.code) await client.storage.from('portfolio-images').remove([cover.storage_path]).catch(() => {});
      if (error.code === 'PGRST202') throw new Error('Apply the admin_import_component migration in Supabase, then try again.');
      if (error.message.includes('portfolio_component_files_source_check')) throw new Error('Apply the component preview limit migration in Supabase, then try again.');
      throw new Error(error.message);
    }

    if (videoFile) {
      const targetId = savedId || project?.id;
      if (!targetId) throw new Error('Component saved, but its ID was missing so cover.mp4 was not attached.');
      await saveCoverVideoAsset(targetId, videoFile, plan.title);
    }

    if (project?.is_published) {
      const { data } = await client.auth.getSession();
      fetch('/api/deploy/rebuild', { method: 'POST', headers: { authorization: `Bearer ${data?.session?.access_token || ''}` } }).catch(() => {});
    }
    const message = project ? `Updated ${plan.slug}.` : `Added ${plan.slug} as a draft.`;
    ui.done(message);
    return message;
  } catch (e) {
    ui.fail(`${e.message} ${unsure ? 'Check the component before trying again.' : 'Nothing was changed.'}`);
    return null;
  } finally {
    busy = false;
  }
}
