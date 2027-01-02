// Projects tab: card grid, showcase preview, search/filter/sort, select and reorder modes,
// bulk actions, duplicate, delete and JSON export/import.

import { $, $$, h, debounce, announce, downloadFile, formatDateTime } from './dom.js';
import { client, run } from './api.js';
import { acceptZipDrop } from './component-upload-dialog.js';
import { toast, confirmDialog, confirmDiscard, registerDirty, stateBlock, skeletonProjectCards, setBusy } from './ui.js';
import {
  sortProjects, filterProjects, hasActiveFilters, moveInArray, sameOrder, topSortOrder, stats,
} from './model.js';
import { buildExport, parseImport, IMPORT_MAX_BYTES, validateProject, LIMITS, WORK_TYPES, slugify } from './validators.js';
import { removeUnreferencedImages, collectAssetObjects, removeAssetObjects } from './images.js';
import { importComponentZip } from './component-import.js';
import { itemUrl } from '../site/item-path.js';
import { createCoverMedia } from '../site/cover-media.js';
import { showProject } from './showcase-preview.js';

const TABLE = 'portfolio_projects';
const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  more: '<circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1-4.4-4.3 6.1-.9Z"/>',
  starFilled: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 16.9 6.6 19.8l1-6.1-4.4-4.3 6.1-.9Z" fill="currentColor"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="m3 3 18 18"/><path d="M10.6 6.2A10.7 10.7 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.5 6 10 6a10 10 0 0 0 5.4-1.6"/><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2"/>',
  slug: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.3 4.6"/><path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1l1.5-1.5"/>',
  share: '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
};

function icon(name, className = 'btn-ico') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICON_PATHS[name] || '';
  return svg;
}

function projectLink(project) {
  const path = itemUrl(project);
  return path ? `${window.location.origin}${path}` : (project.project_url || null);
}

async function copyText(text, successMessage) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(successMessage, { kind: 'success' });
  } catch {
    toast('Could not copy to clipboard.', { kind: 'error' });
  }
}

async function shareProject(project) {
  const url = projectLink(project);
  if (!url) { toast('This project has no link to share yet.', { kind: 'info' }); return; }
  if (navigator.share) {
    try {
      await navigator.share({ title: project.title, text: project.summary || '', url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  await copyText(url, `Link copied for “${project.title}”.`);
}

export function initProjects({ editor, onUpgradeNeeded }) {
  const els = {
    list: $('#projectList'),
    state: $('#projectsState'),
    query: $('#filterQuery'),
    status: $('#filterStatus'),
    category: $('#filterCategory'),
    workType: $('#filterWorkType'),
    workTypeField: $('#filterWorkTypeField'),
    published: $('#filterPublished'),
    sort: $('#sortMode'),
    clear: $('#clearFiltersBtn'),
    hint: $('#reorderHint'),
    reorderBar: $('#reorderBar'),
    reorderText: $('#reorderText'),
    saveOrder: $('#saveOrderBtn'),
    undoOrder: $('#undoOrderBtn'),
    bulkBar: $('#bulkBar'),
    bulkText: $('#bulkText'),
    selectAll: $('#selectAll'),
    count: $('#resultCount'),
    view: $('#projectsListView'),
    selectMode: $('#selectModeBtn'),
    reorderMode: $('#reorderModeBtn'),
    doneMode: $('#doneModeBtn'),
    categoryOptions: $('#categoryOptions'),
  };

  let projects = [];
  let loadState = 'idle'; // idle | loading | error | ready
  let loadError = '';
  let pendingOrder = null; // full list of ids in the unsaved order, or null
  let reorderMissing = false;
  let busy = false;
  const selected = new Set();
  let mode = 'browse'; // browse | select | reorder
  // Each quick action: which projects it would change, and how. Used by the bulk bar and the rows.
  const ACTIONS = {
    publish: { id: 'bulkPublish', label: 'Publish', done: 'Published', applies: (p) => !p.is_published, patch: { is_published: true } },
    unpublish: { id: 'bulkUnpublish', label: 'Unpublish', done: 'Unpublished', applies: (p) => p.is_published, patch: { is_published: false } },
    feature: { id: 'bulkFeature', label: 'Feature', done: 'Added to Featured', applies: (p) => p.status === 'active', patch: { status: 'featured' } },
    unfeature: { id: 'bulkUnfeature', label: 'Unfeature', done: 'Removed from Featured', applies: (p) => p.status === 'featured', patch: { status: 'active' } },
    archive: { id: 'bulkArchive', label: 'Archive', done: 'Archived', applies: (p) => p.status !== 'archived', patch: { status: 'archived' } },
    restore: { id: 'bulkRestore', label: 'Restore', done: 'Restored', applies: (p) => p.status === 'archived', patch: { status: 'active' } },
  };
  const selectedProjects = () => [...selected].map(byId).filter(Boolean);
  const filters = { query: '', status: '', category: '', published: '', workType: '' };
  let scope = ''; // work type this view is limited to ('' = all, 'none' = unclassified)
  const inScope = (p) => !scope || (scope === 'none' ? !p.work_type : p.work_type === scope);
  const scoped = () => projects.filter(inScope);
  let sortMode = 'manual';

  registerDirty('reorder', () => hasPendingOrder());

  // ---- derived state --------------------------------------------------------------
  const manualIds = () => sortProjects(projects, 'manual').map((p) => p.id);
  const hasPendingOrder = () => Boolean(pendingOrder) && !sameOrder(pendingOrder, manualIds());
  const currentIds = () => (hasPendingOrder() ? pendingOrder : manualIds());
  const byId = (id) => projects.find((p) => p.id === id);
  const canReorder = () =>
    mode === 'reorder' && sortMode === 'manual' && !hasActiveFilters(filters) && !busy && loadState === 'ready' && !reorderMissing;

  function visibleProjects() {
    const base = sortMode === 'manual' ? currentIds().map(byId).filter(Boolean) : sortProjects(projects, sortMode);
    return filterProjects(base.filter(inScope), filters);
  }
  const scopedIds = () => currentIds().filter((id) => { const p = byId(id); return p && inScope(p); });

  const categories = () =>
    [...new Set(projects.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  // ---- loading -----------------------------------------------------------------------
  async function load() {
    loadState = 'loading';
    render();
    try {
      projects = (await run(() => client.from(TABLE).select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false }))) || [];
      // Attach derived cover image URL and optional looping cover video URL from portfolio_assets.
      if (projects.length) {
        const coverRows = await run(() => client.from('portfolio_assets')
          .select('portfolio_project_id, media_kind, role, bucket, storage_path, external_url, sort_order')
          .in('portfolio_project_id', projects.map((p) => p.id))
          .order('sort_order', { ascending: true })).catch(() => []);
        const byProject = {};
        for (const a of coverRows || []) (byProject[a.portfolio_project_id] ||= []).push(a);
        const baseUrl = (window.BELAL_PORTFOLIO_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
        const resolveAsset = (hit) => {
          if (!hit) return null;
          if (hit.external_url) return hit.external_url;
          if (hit.storage_path && hit.bucket && baseUrl) {
            const encoded = hit.storage_path.split('/').map(encodeURIComponent).join('/');
            return `${baseUrl}/storage/v1/object/public/${encodeURIComponent(hit.bucket)}/${encoded}`;
          }
          return null;
        };
        for (const p of projects) {
          const list = byProject[p.id] || [];
          const imgs = list.filter((a) => a.media_kind === 'image');
          const hit = imgs.find((a) => a.role === 'cover')
            || imgs.find((a) => a.role === 'opengraph')
            || imgs.find((a) => a.role === 'poster')
            || imgs[0];
          const vid = list.find((a) => a.media_kind === 'video' && a.role === 'cover');
          p.image_url = resolveAsset(hit);
          p.cover_video_url = resolveAsset(vid);
        }
      }
      const ids = new Set(projects.map((p) => p.id));
      for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);
      if (pendingOrder) {
        const kept = pendingOrder.filter((id) => ids.has(id));
        const fresh = manualIds().filter((id) => !kept.includes(id));
        pendingOrder = [...fresh, ...kept];
      }
      loadState = 'ready';
      loadError = '';
    } catch (error) {
      console.error('Project query failed', error);
      loadState = 'error';
      loadError = error.message;
    }
    render();
    editor.setCategories(categories());
  }

  // ---- rendering ----------------------------------------------------------------------
  function renderStats() {
    const s = stats(scoped());
    const ready = loadState === 'ready';
    $('#statTotal').textContent = ready ? String(s.total) : '–';
    $('#statPublished').textContent = ready ? String(s.published) : '–';
    $('#statFeatured').textContent = ready ? String(s.featured) : '–';
    $('#statHidden').textContent = ready ? String(s.hidden) : '–';
  }

  function renderFilterOptions() {
    const current = els.category.value;
    els.category.replaceChildren(
      h('option', { value: '' }, 'All categories'),
      ...categories().map((c) => h('option', { value: c }, c)),
    );
    els.category.value = categories().includes(current) ? current : '';
    filters.category = els.category.value;
    // Type controls only appear once the database has the work_type column.
    els.workTypeField.hidden = Boolean(scope) || !projects.some((p) => 'work_type' in p);
    els.categoryOptions.replaceChildren(...[...new Set([...categories(), ...Object.values(WORK_TYPES)])].map((c) => h('option', { value: c })));
  }

  function renderBars(visible) {
    const dirty = hasPendingOrder();
    els.reorderBar.hidden = !dirty;
    if (dirty) {
      const base = manualIds();
      const moved = currentIds().filter((id, i) => id !== base[i]).length;
      els.reorderText.textContent = `Unsaved order: ${moved} project${moved === 1 ? '' : 's'} moved. The public site is not changed until you save.`;
    }
    els.saveOrder.disabled = busy;
    els.undoOrder.disabled = busy;

    els.bulkBar.hidden = mode !== 'select' || selected.size === 0;
    els.bulkText.textContent = `${selected.size} selected`;
    for (const button of $$('button', els.bulkBar)) button.disabled = busy;
    const picked = selectedProjects();
    for (const action of Object.values(ACTIONS)) {
      const button = $(`#${action.id}`);
      const count = picked.filter(action.applies).length;
      button.disabled = busy || !count;
      button.textContent = count && count < picked.length ? `${action.label} (${count})` : action.label;
      button.title = picked.length && !count ? `Nothing selected to ${action.label.toLowerCase()}` : '';
    }

    const visibleSelected = visible.filter((p) => selected.has(p.id)).length;
    els.selectAll.checked = visible.length > 0 && visibleSelected === visible.length;
    els.selectAll.indeterminate = visibleSelected > 0 && visibleSelected < visible.length;
    els.selectAll.disabled = !visible.length || busy;
    els.view.dataset.mode = mode;
    els.selectAll.closest('label').hidden = mode !== 'select';
    els.selectMode.hidden = els.reorderMode.hidden = mode !== 'browse';
    els.selectMode.disabled = els.reorderMode.disabled = !visible.length || busy;
    els.reorderMode.disabled ||= reorderMissing || scoped().length < 2;
    els.doneMode.hidden = mode === 'browse';
    els.clear.hidden = !hasActiveFilters(filters) && sortMode === 'manual';
  }

  function renderHint() {
    if (reorderMissing) els.hint.textContent = 'Reordering needs the latest database migration.';
    else if (mode === 'reorder') els.hint.textContent = 'Drag a handle, or focus it and use the arrow keys. This is the order of your public site.';
    else if (mode === 'select') els.hint.textContent = 'Click projects to select them.';
    else els.hint.textContent = '';
  }

  // ---- modes ---------------------------------------------------------------------------
  async function setMode(next) {
    if (next === mode) return;
    const previous = mode;
    if (previous === 'reorder' && hasPendingOrder() && !(await confirmDiscard(['reorder']))) return;
    mode = next;
    pendingOrder = null;
    selected.clear();
    if (next === 'reorder') {
      // The site order is only meaningful on the unfiltered list.
      els.query.value = els.status.value = els.category.value = els.workType.value = els.published.value = '';
      els.sort.value = 'manual';
      syncFilters();
    } else render();
    const target = next !== 'browse' ? els.doneMode : previous === 'select' ? els.selectMode : els.reorderMode;
    target.focus({ preventScroll: true });
    announce(next === 'browse' ? `Left ${previous} mode.` : `${next === 'select' ? 'Select' : 'Reorder'} mode.`);
  }

  function toggleSelected(id, on = !selected.has(id)) {
    if (on) selected.add(id); else selected.delete(id);
    const item = els.list.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (item) {
      item.classList.toggle('is-selected', on);
      item.querySelector('.project-select input').checked = on;
      item.querySelector('.project-open').setAttribute('aria-pressed', String(on));
    }
    renderBars(visibleProjects());
  }

  function render() {
    renderStats();
    renderFilterOptions();
    els.state.replaceChildren();
    els.list.replaceChildren();
    els.list.removeAttribute('aria-busy');

    if (loadState === 'loading' || loadState === 'idle') {
      els.list.setAttribute('aria-busy', 'true');
      els.list.append(skeletonProjectCards(6));
      els.count.textContent = '';
      renderBars([]);
      renderHint();
      return;
    }
    if (loadState === 'error') {
      els.state.append(stateBlock({
        kind: 'error', title: 'Could not load projects', message: loadError,
        action: { label: 'Try again', onClick: load },
      }));
      renderBars([]);
      els.count.textContent = '';
      return;
    }

    const visible = visibleProjects();
    if (!projects.length) {
      els.state.append(stateBlock({
        kind: 'empty', title: 'No projects yet',
        message: 'Add your first project and it will appear on your public portfolio.',
        action: { label: 'Add one', onClick: () => editor.open(null, { workType: presetType() }) },
      }));
    } else if (!visible.length) {
      els.state.append(stateBlock({
        kind: 'empty', title: 'No projects match',
        message: 'Try a different search or clear the filters.',
        action: { label: 'Clear filters', onClick: clearFilters },
      }));
    }
    visible.forEach((project) => els.list.append(projectItem(project)));
    els.count.textContent = projects.length ? `${visible.length} of ${scoped().length} shown` : '';
    renderBars(visible);
    renderHint();
  }

  const tag = (content, extra = '') => h('span', { class: `project-tag ${extra}`.trim() }, content);

  function projectItem(project) {
    const reorderable = canReorder();
    const isHidden = !project.is_published || project.status === 'archived';
    const placeholder = () => h('span', { class: 'project-thumb project-thumb-empty', 'aria-hidden': 'true' }, '▣');
    const thumb = (project.image_url || project.cover_video_url)
      ? createCoverMedia({
        imageUrl: project.image_url || null,
        videoUrl: project.cover_video_url || null,
        className: 'project-thumb',
        lazy: true,
        playMode: 'hover',
        onError: (e) => e.target.closest('.cover-media-wrap, img')?.replaceWith(placeholder()),
      })
      : placeholder();

    const menuButton = (label, text, iconName, onclick, extra = {}) =>
      h('button', {
        class: 'btn btn-outline btn-sm btn-icon', type: 'button', 'aria-label': `${label}: ${project.title}`,
        onclick: (e) => {
          const menu = e.currentTarget.closest('.row-menu');
          if (menu) menu.open = false;
          onclick(e);
        },
        disabled: busy, ...extra,
      }, icon(iconName), text);

    const link = projectLink(project);
    const isFeatured = project.status === 'featured';

    const isSelected = selected.has(project.id);
    const title = mode === 'reorder'
      ? h('strong', {}, project.title)
      : h('button', {
        class: 'project-open', type: 'button',
        ...(mode === 'select' ? { 'aria-pressed': String(isSelected) } : { 'aria-haspopup': 'dialog' }),
        onclick: (e) => (mode === 'select'
          ? toggleSelected(project.id)
          : showProject(project, visibleProjects(), e.currentTarget)),
      }, project.title);
    const meta = [scope ? null : WORK_TYPES[project.work_type], project.category].filter(Boolean).join(', ');

    return h('li', { class: `project-item${isHidden ? ' is-hidden' : ''}${isSelected ? ' is-selected' : ''}`, dataset: { id: project.id, type: project.work_type || '' } },
      h('div', { class: 'project-media' },
        thumb,
        mode === 'select' ? h('div', { class: 'project-select' },
          h('input', {
            type: 'checkbox', checked: isSelected, 'aria-label': `Select ${project.title}`,
            onchange: (e) => toggleSelected(project.id, e.target.checked),
          })) : null,
        mode === 'reorder' ? h('button', {
          class: 'drag-handle', type: 'button', dataset: { action: 'handle' },
          'aria-label': `Reorder ${project.title}. Drag, or press the arrow keys.`,
          disabled: !reorderable,
          onpointerdown: (e) => startDrag(e, e.currentTarget.closest('.project-item')),
          onkeydown: (e) => handleKeys(e, project),
        }, '⠿') : null),
      h('div', { class: 'project-main' },
        h('h3', { class: 'project-title' }, title),
        meta ? h('p', { class: 'project-meta' }, meta) : null,
        h('p', { class: 'project-state' },
          tag(project.is_published ? 'Published' : 'Draft', project.is_published ? 'tag-live' : 'tag-draft'),
          isFeatured ? tag([icon('starFilled', 'tag-ico'), 'Featured'], 'tag-featured') : null,
          project.status === 'archived' ? tag('Archived', 'tag-archived') : null),
        project.summary ? h('p', { class: 'project-summary' }, project.summary) : null),
      mode !== 'browse' ? null :
      h('div', { class: 'project-actions' },
        h('span', { class: 'project-date' }, `Updated ${formatDateTime(project.updated_at)}`),
        h('button', { class: 'btn btn-outline btn-sm btn-icon', type: 'button', disabled: busy, 'aria-label': `Edit: ${project.title}`, onclick: () => editor.open(project) }, icon('edit'), 'Edit'),
        h('details', { class: 'row-menu' },
          h('summary', { class: 'btn btn-outline btn-sm btn-icon', 'aria-label': `More actions: ${project.title}` }, icon('more')),
          h('div', { class: 'row-menu-list' },
            project.status === 'archived'
              ? quick(project, 'restore', 'Restore', 'restore', 'restore')
              : menuButton(
                isFeatured ? 'Unfeature' : 'Feature',
                isFeatured ? 'Unfeature' : 'Feature',
                isFeatured ? 'starFilled' : 'star',
                () => apply(isFeatured ? 'unfeature' : 'feature', [project], 'feature'),
                { class: 'btn btn-outline btn-sm btn-icon btn-feature', 'aria-pressed': String(isFeatured), dataset: { action: 'feature' } },
              ),
            quick(
              project,
              project.is_published ? 'unpublish' : 'publish',
              project.is_published ? 'Unpublish' : 'Publish',
              'publish',
              project.is_published ? 'eyeOff' : 'eye',
            ),
            h('hr', { class: 'row-menu-sep', role: 'separator' }),
            menuButton('Copy slug', 'Copy slug', 'slug', () => copyText(project.slug, `Slug copied: ${project.slug}`), {
              disabled: busy || !project.slug,
              title: project.slug ? project.slug : 'No slug set',
            }),
            menuButton('Copy link', 'Copy link', 'link', () => copyText(link, `Link copied for “${project.title}”.`), {
              disabled: busy || !link,
              title: link || 'No link available',
            }),
            menuButton('Share', 'Share', 'share', () => shareProject(project), {
              disabled: busy || !link,
              title: link || 'No link available',
            }),
            h('hr', { class: 'row-menu-sep', role: 'separator' }),
            menuButton('Duplicate', 'Duplicate', 'copy', () => duplicate(project)),
            project.status === 'archived' ? null : menuButton('Archive', 'Archive', 'archive', () => archive([project])),
            h('hr', { class: 'row-menu-sep', role: 'separator' }),
            menuButton('Delete', 'Delete…', 'trash', () => remove([project]), { class: 'btn btn-outline btn-sm btn-icon btn-danger-outline' })))));
  }

  function quick(project, key, text, slot = key, iconName = null) {
    return h('button', {
      class: 'btn btn-outline btn-sm btn-icon', type: 'button', disabled: busy, dataset: { action: slot },
      'aria-label': `${text}: ${project.title}`,
      onclick: (e) => {
        const menu = e.currentTarget.closest('.row-menu');
        if (menu) menu.open = false;
        apply(key, [project], slot);
      },
    }, iconName ? icon(iconName) : null, text);
  }

  // ---- reordering -----------------------------------------------------------------------
  function setOrder(ids, focusId, focusAction) {
    if (scope && ids.length < currentIds().length) {
      // Reordered only this type's items: put them back into the slots they occupied in the full order.
      const mine = new Set(ids); let i = 0;
      ids = currentIds().map((id) => (mine.has(id) ? ids[i++] : id));
    }
    pendingOrder = ids;
    render();
    if (focusId) {
      const item = els.list.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
      const target = item && (item.querySelector(`[data-action="${focusAction}"]:not(:disabled)`)
        || item.querySelector('[data-action="handle"]:not(:disabled)'));
      target?.focus();
    }
  }

  function moveBy(id, delta, focusAction = delta < 0 ? 'up' : 'down') {
    if (!canReorder()) return;
    const ids = scopedIds();
    const from = ids.indexOf(id);
    const to = Math.min(Math.max(from + delta, 0), ids.length - 1);
    if (from < 0 || from === to) return;
    setOrder(moveInArray(ids, from, to), id, focusAction);
    announce(`${byId(id).title} moved to position ${to + 1} of ${ids.length}.`);
  }

  function handleKeys(event, project) {
    const arrows = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
    if (event.key in arrows) {
      event.preventDefault();
      moveBy(project.id, arrows[event.key], 'handle');
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const ids = scopedIds();
      const at = ids.indexOf(project.id);
      moveBy(project.id, event.key === 'Home' ? -at : ids.length - 1 - at, 'handle');
    }
  }

  /**
   * Pointer-based drag (mouse, pen and touch). The dragged row stays in the DOM
   * as a dimmed placeholder; a floating clone follows the pointer, and rows are
   * re-ordered visually with CSS `order`, so no node is detached mid-gesture
   * (which would drop touch pointer capture). The DOM is rebuilt on drop.
   */
  function startDrag(event, item) {
    if (!canReorder() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();

    const rows = $$('.project-item', els.list);
    const order = [...rows];
    const rect = item.getBoundingClientRect();
    const offsetY = event.clientY - rect.top;
    const offsetX = event.clientX - rect.left;
    const ghost = item.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { width: `${rect.width}px`, left: `${rect.left}px`, top: `${rect.top}px` });
    document.body.append(ghost);
    item.classList.add('drag-placeholder');
    document.body.classList.add('is-dragging');
    order.forEach((row, i) => { row.style.order = String(i); });

    let pointerY = event.clientY;
    let pointerX = event.clientX;
    let frame = 0;
    let finished = false;

    // Grid: take the place of whichever card the pointer is over.
    let lastOver = null;
    const reposition = () => {
      const over = order.find((row) => {
        const r = row.getBoundingClientRect();
        return pointerX >= r.left && pointerX <= r.right && pointerY >= r.top && pointerY <= r.bottom;
      });
      if (over === lastOver) return;
      lastOver = over;
      if (!over || over === item) return;
      const to = order.indexOf(over);
      order.splice(order.indexOf(item), 1);
      order.splice(to, 0, item);
      order.forEach((row, i) => { row.style.order = String(i); });
    };

    const tick = () => {
      const edge = 90;
      if (pointerY < edge) window.scrollBy(0, -Math.ceil((edge - pointerY) / 5));
      else if (pointerY > window.innerHeight - edge) window.scrollBy(0, Math.ceil((pointerY - (window.innerHeight - edge)) / 5));
      reposition();
      frame = requestAnimationFrame(tick);
    };

    const onMove = (e) => {
      pointerY = e.clientY;
      pointerX = e.clientX;
      ghost.style.left = `${e.clientX - offsetX}px`;
      ghost.style.top = `${e.clientY - offsetY}px`;
    };
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      ghost.remove();
      document.body.classList.remove('is-dragging');
      item.classList.remove('drag-placeholder');
      rows.forEach((row) => { row.style.order = ''; });
      if (!commit) return;
      const ids = order.map((row) => row.dataset.id);
      if (sameOrder(ids, scopedIds())) return;
      setOrder(ids, item.dataset.id, 'handle');
      announce(`${byId(item.dataset.id).title} moved to position ${ids.indexOf(item.dataset.id) + 1} of ${ids.length}.`);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    frame = requestAnimationFrame(tick);
  }

  async function saveOrder() {
    if (!hasPendingOrder()) return;
    busy = true;
    setBusy(els.saveOrder, true, 'Saving…');
    renderBars(visibleProjects());
    try {
      await run(() => client.rpc('admin_reorder_projects', { p_ids: pendingOrder }));
      pendingOrder = null;
      toast('Project order saved. The public site now uses it.', { kind: 'success' });
    } catch (error) {
      if (error.missing) { reorderMissing = true; onUpgradeNeeded?.(); }
      toast(`Could not save the order. ${error.message}`, { kind: 'error' });
    } finally {
      busy = false;
      setBusy(els.saveOrder, false);
    }
    await load();
  }

  function undoOrder() {
    pendingOrder = null;
    render();
    announce('Order changes undone.');
  }

  // ---- filters ---------------------------------------------------------------------------------
  function syncFilters() {
    filters.query = els.query.value;
    filters.status = els.status.value;
    filters.category = els.category.value;
    filters.workType = els.workType.value;
    filters.published = els.published.value;
    sortMode = els.sort.value;
    const visible = new Set(visibleProjects().map((p) => p.id));
    for (const id of [...selected]) if (!visible.has(id)) selected.delete(id);
    render();
  }

  function clearFilters() {
    els.query.value = '';
    els.status.value = '';
    els.category.value = '';
    els.workType.value = '';
    els.published.value = '';
    els.sort.value = 'manual';
    syncFilters();
    els.query.focus();
  }

  // ---- mutations -----------------------------------------------------------------------------------
  async function mutate(label, task) {
    busy = true;
    render();
    try {
      await task();
      return true;
    } catch (error) {
      console.error(`${label} failed`, error);
      toast(`${label} failed. ${error.message}`, { kind: 'error' });
      return false;
    } finally {
      busy = false;
    }
  }

  const summarize = (list) => {
    const lines = list.slice(0, 5).map((p) => `“${p.title}”`);
    if (list.length > 5) lines.push(`…and ${list.length - 5} more`);
    return lines;
  };

  /** Runs one quick action on the projects it actually changes, then updates them in place. */
  async function apply(key, list, focusAction) {
    const action = ACTIONS[key];
    const targets = list.filter(action.applies);
    if (!targets.length || busy) return;
    const ids = targets.map((p) => p.id);
    const scrollY = window.scrollY;
    const ok = await mutate('Update', async () => {
      // .select() makes a silent RLS denial (0 rows) visible instead of looking like success.
      const rows = await run(() => client.from(TABLE).update(action.patch).in('id', ids).select('*'));
      rows.forEach((row) => Object.assign(byId(row.id) || {}, row));
      if (rows.length !== ids.length) throw new Error(`Only ${rows.length} of ${ids.length} projects were updated.`);
    });
    render();
    window.scrollTo(0, scrollY);
    if (focusAction) {
      els.list.querySelector(`[data-id="${CSS.escape(ids[0])}"] [data-action="${focusAction}"]`)?.focus({ preventScroll: true });
    }
    if (!ok) return;
    toast(targets.length === 1 ? `${action.done}: “${targets[0].title}”.` : `${action.done} (${targets.length}).`, { kind: 'success' });
    if (key === 'publish' && targets.some((p) => p.status === 'archived')) {
      toast('Archived projects stay hidden until you restore them.', { kind: 'info' });
    }
  }

  async function archive(list) {
    const picked = list.filter(ACTIONS.archive.applies);
    if (!picked.length) return;
    const ok = await confirmDialog({
      title: `Archive ${picked.length} project${picked.length === 1 ? '' : 's'}?`,
      message: 'Archived projects are hidden from the public site and the AI assistant. Use Restore to bring them back.',
      details: summarize(picked),
      confirmLabel: 'Archive',
    });
    if (ok) await apply('archive', picked);
  }

  async function remove(list) {
    if (!list.length) return;
    const many = list.length > 1;
    const confirmed = await confirmDialog({
      title: many ? `Delete ${list.length} projects?` : `Delete “${list[0].title}”?`,
      message: 'This permanently deletes the project from the database and cannot be undone. Use Export JSON first if you might want it back.',
      details: many ? summarize(list) : [],
      confirmLabel: many ? `Delete ${list.length} projects` : 'Delete project',
      danger: true,
    });
    if (!confirmed) return;

    const ids = list.map((p) => p.id);
    const ownedFiles = await collectAssetObjects(ids); // rows cascade away with the project; files would be orphaned
    const ok = await mutate('Delete', async () => {
      const rows = await run(() => client.from(TABLE).delete().in('id', ids).select('id'));
      if (rows.length !== ids.length) throw new Error(`Only ${rows.length} of ${ids.length} projects were deleted.`);
    });
    if (ok) {
      ids.forEach((id) => selected.delete(id));
      if (pendingOrder) pendingOrder = pendingOrder.filter((id) => !ids.includes(id));
      toast(many ? `${ids.length} projects deleted.` : 'Project deleted.', { kind: 'success' });
      removeUnreferencedImages(list.map((p) => p.image_url), projects.filter((p) => !ids.includes(p.id)));
      removeAssetObjects(ownedFiles);
    }
    await load();
  }

  async function duplicate(project) {
    const ok = await mutate('Duplicate', async () => {
      const title = `Copy of ${project.title}`.slice(0, LIMITS.title);
      const { value } = validateProject({
        ...project,
        title,
        is_published: false,
        // Slugs are unique: give the copy its own (only when the column exists).
        ...('slug' in project ? { slug: project.slug ? `${slugify(title).slice(0, 70)}-${Math.random().toString(36).slice(2, 6)}` : '' } : {}),
      });
      delete value.image_url;
      const created = await run(() => client.from(TABLE)
        .insert({ ...value, sort_order: topSortOrder(projects) }).select('id').single());
      // Place the copy directly below the original.
      const ids = manualIds().filter((id) => id !== created.id);
      ids.splice(ids.indexOf(project.id) + 1, 0, created.id);
      try {
        await run(() => client.rpc('admin_reorder_projects', { p_ids: ids }));
      } catch {
        toast('The copy was added at the top of the list (it could not be placed next to the original).', { kind: 'info' });
      }
    });
    if (ok) toast('Duplicated as an unpublished draft. Review it, then publish.', { kind: 'success' });
    await load();
  }

  // ---- export / import -----------------------------------------------------------------------------------
  function exportJson() {
    if (!projects.length) { toast('There are no projects to export.', { kind: 'info' }); return; }
    const data = buildExport(sortProjects(projects, 'manual'));
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`portfolio-projects-${stamp}.json`, `${JSON.stringify(data, null, 2)}\n`);
    toast(`Exported ${projects.length} project${projects.length === 1 ? '' : 's'}.`, { kind: 'success' });
  }

  async function importJson(file) {
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) { toast('That file is larger than 1 MB.', { kind: 'error' }); return; }
    const { rows, errors } = parseImport(await file.text());
    const problems = errors.slice(0, 6).map((e) => `${e.label}: ${e.messages[0]}`);
    if (errors.length > 6) problems.push(`…and ${errors.length - 6} more problems`);

    if (!rows.length) {
      await confirmDialog({
        title: 'Nothing to import', message: 'No valid projects were found in that file.',
        details: problems, confirmLabel: 'OK', cancelLabel: 'Close',
      });
      return;
    }
    const existing = new Set(projects.map((p) => p.title.trim().toLowerCase()));
    const dupes = rows.filter((r) => existing.has(r.title.toLowerCase())).length;
    const details = [
      `${rows.filter((r) => r.is_published).length} will be published, ${rows.filter((r) => !r.is_published).length} saved as drafts.`,
      dupes ? `${dupes} share a title with an existing project and will be added again.` : null,
      errors.length ? `${errors.length} skipped because of problems:` : null,
      ...problems,
    ].filter(Boolean);
    const go = await confirmDialog({
      title: `Import ${rows.length} project${rows.length === 1 ? '' : 's'}?`,
      message: 'They are added at the end of the list. Nothing existing is changed or removed.',
      details, confirmLabel: `Import ${rows.length}`,
    });
    if (!go) return;

    const start = (projects.length ? Math.max(...projects.map((p) => p.sort_order)) : 0) + 10;
    const ok = await mutate('Import', async () => {
      await run(() => client.from(TABLE)
        .insert(rows.map(({ image_url, ...row }, i) => ({ ...row, sort_order: start + i * 10 }))).select('id'));
    });
    if (ok) toast(`Imported ${rows.length} project${rows.length === 1 ? '' : 's'}.`, { kind: 'success' });
    await load();
  }

  // ---- wiring ----------------------------------------------------------------------------------------------
  els.query.addEventListener('input', debounce(syncFilters, 150));
  for (const control of [els.status, els.category, els.workType, els.published, els.sort]) {
    control.addEventListener('change', syncFilters);
  }
  els.clear.addEventListener('click', clearFilters);
  els.selectMode.addEventListener('click', () => setMode('select'));
  els.reorderMode.addEventListener('click', () => setMode('reorder'));
  els.doneMode.addEventListener('click', () => setMode('browse'));
  els.view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode !== 'browse' && !event.defaultPrevented) { event.preventDefault(); setMode('browse'); }
  });
  els.saveOrder.addEventListener('click', saveOrder);
  els.undoOrder.addEventListener('click', undoOrder);
  els.selectAll.addEventListener('change', () => {
    const checked = els.selectAll.checked;
    visibleProjects().forEach((p) => (checked ? selected.add(p.id) : selected.delete(p.id)));
    render();
  });
  for (const key of ['publish', 'unpublish', 'feature', 'unfeature', 'restore']) {
    $(`#${ACTIONS[key].id}`).addEventListener('click', () => apply(key, selectedProjects()));
  }
  $('#bulkArchive').addEventListener('click', () => archive(selectedProjects()));
  // Only one row menu open at a time; flip upward when near the viewport bottom; close on outside click or Escape.
  const closeMenus = (except) => $$('.row-menu[open]', els.list).forEach((menu) => { if (menu !== except) menu.open = false; });
  document.addEventListener('click', (event) => closeMenus(event.target.closest('.row-menu')));
  els.list.addEventListener('toggle', (event) => {
    const menu = event.target;
    if (!menu.classList?.contains('row-menu') || !menu.open) return;
    closeMenus(menu);
    const list = menu.querySelector('.row-menu-list');
    if (!list) return;
    menu.classList.remove('is-up');
    const triggerRect = menu.getBoundingClientRect();
    const spaceBelow = window.innerHeight - triggerRect.bottom;
    const needed = list.offsetHeight + 12;
    if (spaceBelow < needed && triggerRect.top > needed) menu.classList.add('is-up');
  }, true);
  els.list.addEventListener('keydown', (event) => {
    const menu = event.target.closest('.row-menu[open]');
    if (event.key === 'Escape' && menu) { menu.open = false; menu.querySelector('summary').focus(); }
  });
  $('#bulkDelete').addEventListener('click', () => remove([...selected].map(byId).filter(Boolean)));
  $('#bulkClear').addEventListener('click', () => { selected.clear(); render(); els.doneMode.focus(); });
  const presetType = () => (scope && scope !== 'none' ? scope : '');
  $('#newProjectBtn').addEventListener('click', () => editor.open(null, { workType: presetType() }));
  const zipInput = $('#zipFile');
  $('#zipBtn').addEventListener('click', () => zipInput.click());
  const uploadZip = async (file) => {
    $('#zipBtn').disabled = true;
    try {
      const message = await importComponentZip(file, { sortOrder: topSortOrder(projects) });
      if (message) { toast(message, { kind: 'success' }); await load(); }
    } finally { $('#zipBtn').disabled = false; }
  };
  zipInput.addEventListener('change', async () => {
    const [file] = zipInput.files;
    zipInput.value = '';
    if (file) await uploadZip(file);
  });
  acceptZipDrop($('#projectsListView'), {
    enabled: () => !$('#zipBtn').hidden && !$('#zipBtn').disabled,
    onFile: (file) => (file ? uploadZip(file) : toast('Drop a .zip file.', { kind: 'error' })),
  });
  $('#exportBtn').addEventListener('click', exportJson);
  const importInput = $('#importFile');
  $('#importBtn').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const [file] = importInput.files;
    importInput.value = '';
    await importJson(file);
  });
  $('#refreshProjectsBtn').addEventListener('click', async () => {
    if (hasPendingOrder() && !(await confirmDiscard(['reorder']))) return;
    pendingOrder = null;
    await load();
  });

  const SINGULAR = { website: 'website', app_tool: 'app or tool', graphic_case: 'graphic design', ui_component: 'UI component', edited_video: 'edited video' };
  function setScope(type, label) {
    scope = type || '';
    mode = 'browse';
    pendingOrder = null;
    $('#zipBtn').hidden = scope !== 'ui_component';
    selected.clear();
    $('#h-projects').textContent = label || 'Works';
    $('#projectsEyebrow').textContent = scope === 'none' ? 'Older items without a type: open one and choose its type' : 'Your work';
    $('#newProjectLabel').textContent = scope && scope !== 'none' ? `New ${SINGULAR[scope]}` : 'New item';
    for (const [id, filterValue] of [['filterWorkType', '']]) { $(`#${id}`).value = filterValue; }
    filters.workType = '';
    renderFilterOptions();
    render();
  }

  return {
    setScope,
    load,
    getProjects: () => projects,
    isReady: () => loadState === 'ready',
  };
}
