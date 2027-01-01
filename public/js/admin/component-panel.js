// UI component editor: one variant per format (React+TS+Tailwind, HTML/CSS/JS), each with a preview path,
// exact-version dependencies and source files. Like the other asset panels, saves are immediate and per format.
// Source is stored as text only and is never executed here; the public preview is a prebuilt page under /previews/.
import { $, h } from './dom.js';
import { client, run } from './api.js';
import { buildPreview } from './component-build.js';
import { toast, confirmDialog } from './ui.js';
import {
  FORMATS, orderFiles, validateVariantDraft, parseDependencies, formatDependencies, validatePreviewPath, validateFilePath,
  PREVIEW_FILE, sourceFiles, previewDocument, isGeneratedPreview,
} from '../site/component-model.js';

export function initComponentPanel({ getProject }) {
  const root = $('#componentSection');
  const note = $('#componentNote');
  const body = $('#componentBody');
  let projectId = null;
  let generation = 0;
  let variants = {}; // format -> { row, files }
  let busy = false;
  let drafts = {}; // format -> { dirty, validate(), save() }

  async function load() {
    const mine = ++generation;
    try {
      const rows = await run(() => client.from('portfolio_component_variants')
        .select('id, format, entry_file, dependencies, sort_order').eq('portfolio_project_id', projectId));
      const ids = rows.map((r) => r.id);
      const files = ids.length ? await run(() => client.from('portfolio_component_files')
        .select('id, variant_id, path, source, is_entry, sort_order').in('variant_id', ids)) : [];
      if (mine !== generation) return;
      variants = {};
      for (const r of rows) variants[r.format] = { row: r, files: orderFiles(files.filter((f) => f.variant_id === r.id)) };
      note.hidden = true;
      render();
    } catch (e) {
      if (mine !== generation) return;
      body.replaceChildren();
      note.hidden = false;
      note.textContent = e.missing ? 'Components need the latest database migration. Apply it and refresh.' : `Could not load components. ${e.message}`;
    }
  }

  function render() {
    drafts = {};
    body.replaceChildren(...Object.keys(FORMATS).map(formatBlock));
  }

  function formatBlock(format) {
    const existing = variants[format];
    const previewRow = (existing?.files || []).find((f) => f.path === PREVIEW_FILE) || null;
    const rows = sourceFiles(existing?.files || []).map((f) => ({ id: f.id, path: f.path, source: f.source, is_entry: f.is_entry }));
    if (!rows.length) rows.push({ id: null, path: format === 'react_ts_tailwind' ? 'src/Component.tsx' : 'index.html', source: '', is_entry: true });

    const preview = { value: '' };
    const previewText = h('textarea', { rows: 8, spellcheck: false, class: 'input cmp-admin-source', 'aria-label': `${FORMATS[format].label} preview page`,
      placeholder: format === 'html_css_js' ? 'Leave empty: it is built from your files on save.' : 'Leave empty: it is built from your files on save.' }, previewRow?.source || '');
    const previewHost = h('div', { class: 'cmp-admin-preview' });
    // Empty or generated means "build from the files"; anything else is hand-written and kept.
    const auto = () => !previewText.value.trim() || isGeneratedPreview(previewText.value);
    const build = () => buildPreview(format, rows.map((r) => ({ ...r, path: r.path.trim() })), previewText.value);
    const showPreview = async () => {
      let html = previewText.value;
      if (auto() && rows.some((r) => r.source.trim())) {
        try { html = await build(); } catch (e) { previewHost.replaceChildren(h('p', { class: 'field-error' }, e.message)); return; }
      }
      const doc = previewDocument({ format, files: [...rows.map((r) => ({ ...r })), ...(html.trim() ? [{ path: PREVIEW_FILE, source: html, is_entry: false }] : [])] });
      if (!doc) { previewHost.replaceChildren(h('p', { class: 'hint' }, 'Nothing to preview yet: add an HTML file, or paste a preview page.')); return; }
      const frame = h('iframe', { class: 'cmp-admin-frame', title: 'Preview', sandbox: 'allow-scripts', referrerpolicy: 'no-referrer' });
      frame.srcdoc = doc;
      previewHost.replaceChildren(frame);
    };
    const deps = h('input', { class: 'input', type: 'text', value: formatDependencies(existing?.row.dependencies), placeholder: format === 'react_ts_tailwind' ? 'react@18.3.1, react-dom@18.3.1, tailwindcss@3.4.17' : '', 'aria-label': `${FORMATS[format].label} dependencies` });
    const errorBox = h('p', { class: 'field-error', role: 'alert', hidden: true });
    const filesBox = h('div', { class: 'cmp-admin-files' });

    const paintFiles = () => filesBox.replaceChildren(...rows.map((r, i) => h('div', { class: 'cmp-admin-file' },
      h('div', { class: 'cmp-admin-filebar' },
        h('input', { class: 'input cmp-admin-path', type: 'text', value: r.path, 'aria-label': 'File path', oninput: (e) => { r.path = e.target.value; } }),
        h('label', { class: 'hint' }, h('input', { type: 'radio', name: `entry-${format}`, checked: r.is_entry, onchange: () => { rows.forEach((x) => { x.is_entry = x === r; }); } }), ' Entry'),
        h('button', { class: 'btn btn-outline btn-sm', type: 'button', disabled: rows.length < 2, onclick: () => { rows.splice(i, 1); if (!rows.some((x) => x.is_entry)) rows[0].is_entry = true; paintFiles(); } }, 'Remove')),
      h('textarea', { rows: 10, spellcheck: false, 'aria-label': `Source of ${r.path}`, class: 'input cmp-admin-source', oninput: (e) => { r.source = e.target.value; } }, r.source))));
    paintFiles();

    const draft = drafts[format] = { dirty: false };
    let previewId = previewRow?.id || null;
    draft.validate = () => {
      const errors = validateVariantDraft({ preview: preview.value, depsText: deps.value, files: rows.map((r) => ({ ...r, path: r.path.trim() })) });
      errorBox.hidden = !errors.length;
      errorBox.textContent = errors.join(' ');
      return errors.length ? `${FORMATS[format].label}: ${errors[0]}` : '';
    };

    async function save() {
      if (busy || draft.validate()) return false;
      const draftFiles = rows.map((r) => ({ ...r, path: r.path.trim() }));
      busy = true;
      try {
        // Built before any write, so a broken component never replaces a working one.
        if (auto()) previewText.value = await build();
        const variantRow = await run(() => client.from('portfolio_component_variants').upsert({
          portfolio_project_id: projectId, format,
          dependencies: parseDependencies(deps.value).value,
          entry_file: draftFiles.find((f) => f.is_entry).path,
          build_state: (format === 'html_css_js' || isGeneratedPreview(previewText.value)) ? 'built' : 'none',
          updated_at: new Date().toISOString(),
        }, { onConflict: 'portfolio_project_id,format' }).select('id').single());
        const keep = draftFiles.filter((f) => f.id).map((f) => f.id);
        for (const [order, f] of draftFiles.entries()) {
          const values = { variant_id: variantRow.id, path: validateFilePath(f.path).value, source: f.source, is_entry: !!f.is_entry, sort_order: order, updated_at: new Date().toISOString() };
          if (f.id) await run(() => client.from('portfolio_component_files').update(values).eq('id', f.id).select('id'));
          else { const row = await run(() => client.from('portfolio_component_files').insert(values).select('id').single()); keep.push(row.id); rows[order].id = row.id; } // remembered, so a retry updates it
        }
        // The preview page is a reserved file row; empty text removes it.
        if (previewText.value.trim()) {
          const pv = { variant_id: variantRow.id, path: PREVIEW_FILE, source: previewText.value, is_entry: false, sort_order: 999, updated_at: new Date().toISOString() };
          if (previewId) await run(() => client.from('portfolio_component_files').update(pv).eq('id', previewId).select('id'));
          else { const r = await run(() => client.from('portfolio_component_files').insert(pv).select('id').single()); previewId = r.id; }
          keep.push(previewId);
        }
        // Removals last, so a failed save never loses source that was only partly rewritten.
        const stale = (existing?.files || []).map((f) => f.id).filter((id) => !keep.includes(id));
        if (stale.length) await run(() => client.from('portfolio_component_files').delete().in('id', stale).select('id'));
        draft.dirty = false;
        toast(`${FORMATS[format].label} saved.`, { kind: 'success' });
        return true;
      } catch (e) { errorBox.hidden = false; errorBox.textContent = `Could not save. ${e.message}`; return false; }
      finally { busy = false; }
    }
    draft.save = save;

    async function remove() {
      if (!existing || !(await confirmDialog({ title: `Remove ${FORMATS[format].label}?`, message: 'Its source files are deleted. The component stays published with its other format, if any.', confirmLabel: 'Remove', danger: true }))) return;
      try { await run(() => client.from('portfolio_component_variants').delete().eq('id', existing.row.id).select('id')); toast('Format removed.', { kind: 'success' }); }
      catch (e) { toast(`Could not remove. ${e.message}`, { kind: 'error' }); }
      await load();
    }

    // Added formats open with their preview running; an unused second format stays folded away.
    const block = h('details', { class: 'cmp-admin-format', open: !!existing || !Object.keys(variants).length },
      h('summary', {}, `${FORMATS[format].label}${existing ? '' : ' (not added)'}`),
      h('div', { class: 'cmp-admin-body' },
        h('div', { class: 'image-buttons' }, h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: showPreview }, existing ? 'Refresh preview' : 'Show preview')),
        previewHost,
        h('label', { class: 'hint' }, 'Dependencies (exact versions, allowlisted)'), deps,
        filesBox,
        h('label', { class: 'hint' }, 'Preview page. Built from the files above on save; write your own only to override it.'), previewText,
        h('div', { class: 'image-buttons' },
          h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => { rows.push({ id: null, path: '', source: '', is_entry: false }); paintFiles(); } }, 'Add file'),
          projectId ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: async () => { if (await save()) await load(); } }, existing ? 'Save format' : 'Add format') : null,
          existing ? h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: remove }, 'Remove format') : null),
        errorBox));
    if (existing) showPreview();
    block.addEventListener('input', () => { draft.dirty = true; });
    block.addEventListener('click', (e) => { if (/^(Add file|Remove)$/.test(e.target.textContent)) draft.dirty = true; });
    return block;
  }

  const dirty = () => Object.values(drafts).filter((d) => d.dirty);

  return {
    show({ project, workType, ready }) {
      const visible = !!ready && workType === 'ui_component';
      root.hidden = !visible;
      projectId = project?.id || null;
      generation++;
      if (!visible) { body.replaceChildren(); return; }
      if (!projectId) { note.hidden = true; if (!body.childElementCount) { variants = {}; render(); } return; }
      note.hidden = true; load();
    },
    hasChanges: () => false,
    resetChanges() {},
    pending: () => !root.hidden && dirty().length > 0,
    validate: () => (root.hidden ? '' : dirty().map((d) => d.validate()).find(Boolean) || ''),
    reset: () => { drafts = {}; body.replaceChildren(); },
    async commit(project) {
      projectId = project.id;
      for (const draft of dirty()) {
        if (!(await draft.save())) throw new Error('A component format did not save.');
      }
    },
  };
}
