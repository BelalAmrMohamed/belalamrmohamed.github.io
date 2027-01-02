// Settings tab: built from settings-schema.js so each field is labelled
// Public or Private and validated before it is written to portfolio_settings.

import { $, $$, h } from './dom.js';
import { client, run } from './api.js';
import { toast, registerDirty, stateBlock, setBusy } from './ui.js';
import { SETTING_FIELDS, SETTING_GROUPS, validateSetting } from './settings-schema.js';

const TABLE = 'portfolio_settings';
const SVG_NS = 'http://www.w3.org/2000/svg';

const GROUP_ICONS = {
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  about: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  contact: '<path d="M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11.3 4.6"/><path d="M14 11a5 5 0 0 0-7.1 0L4.1 13.8a5 5 0 0 0 7.1 7.1l1.5-1.5"/>',
  availability: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
  ai: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
};

function groupIcon(id) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = GROUP_ICONS[id] || '<circle cx="12" cy="12" r="3"/>';
  return svg;
}

export function initSettings() {
  const layout = $('#settingsLayout');
  const nav = $('#settingsNav');
  const form = $('#settingsForm');
  const stateBox = $('#settingsState');
  let baseline = {}; // key -> stored value
  let loaded = false;
  let saving = false;

  const input = (key) => document.getElementById(`setting-${key}`);
  const errorBox = (key) => document.getElementById(`setting-${key}-error`);
  const current = () => Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, input(f.key)?.value ?? '']));
  const normalized = (values) => Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, String(values[f.key] ?? '').replace(/\r\n/g, '\n').trim()]));
  const changedFields = () => {
    if (!loaded || saving) return [];
    const now = normalized(current());
    const before = normalized(baseline);
    return SETTING_FIELDS.filter((f) => now[f.key] !== before[f.key]);
  };
  const isDirty = () => changedFields().length > 0;
  registerDirty('settings', isDirty);

  function visibilityPill(isPublic) {
    return h('span', { class: `vis-pill ${isPublic ? 'vis-public' : 'vis-private'}` },
      h('span', { class: 'vis-dot', 'aria-hidden': 'true' }),
      isPublic ? 'Public' : 'Private');
  }

  function fieldControl(field) {
    const id = `setting-${field.key}`;
    const describedBy = [field.help ? `${id}-help` : '', `${id}-error`].filter(Boolean).join(' ');
    const common = { id, name: field.key, class: 'input', 'aria-describedby': describedBy, autocomplete: 'off' };
    if (field.type === 'textarea') {
      return h('textarea', { ...common, class: 'input dashboard-textarea', maxlength: field.max + 200, rows: field.key === 'about_bio' ? 6 : 5 });
    }
    if (field.type === 'select') {
      return h('select', common, Object.entries(field.options).map(([value, label]) => h('option', { value }, label)));
    }
    const type = field.type === 'email' ? 'email' : 'text';
    return h('input', { ...common, type, placeholder: field.placeholder || '', maxlength: (field.max || 300) + 50 });
  }

  function setActiveNav(groupId) {
    if (!nav) return;
    for (const btn of $$('.settings-nav-btn', nav)) {
      const active = btn.dataset.group === groupId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'true' : 'false');
    }
  }

  let navObserver = null;
  function setupScrollSpy() {
    if (navObserver) navObserver.disconnect();
    if (typeof IntersectionObserver === 'undefined' || !nav) return;
    const visible = new Set();
    navObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = entry.target.id.replace('settings-group-', '');
        if (entry.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      const first = SETTING_GROUPS.find((g) => visible.has(g.id));
      if (first) setActiveNav(first.id);
    }, { rootMargin: '-18% 0px -60% 0px', threshold: 0 });
    for (const group of SETTING_GROUPS) {
      const section = document.getElementById(`settings-group-${group.id}`);
      if (section) navObserver.observe(section);
    }
  }

  function build() {
    if (nav) {
      nav.replaceChildren(...SETTING_GROUPS.map((group, idx) =>
        h('button', {
          type: 'button',
          class: `settings-nav-btn${idx === 0 ? ' is-active' : ''}`,
          dataset: { group: group.id },
          'aria-current': idx === 0 ? 'true' : 'false',
          onclick: () => {
            setActiveNav(group.id);
            const target = document.getElementById(`settings-group-${group.id}`);
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
        },
        h('span', { class: 'settings-nav-ico', 'aria-hidden': 'true' }, groupIcon(group.id)),
        h('span', { class: 'settings-nav-label' }, group.title),
        h('span', { class: 'settings-nav-dirty', dataset: { dirtyFor: group.id }, 'aria-label': 'Unsaved changes', hidden: true }),
        h('span', { class: `settings-nav-dot ${group.isPublic ? 'is-public' : 'is-private'}`, title: group.isPublic ? 'Public' : 'Private', 'aria-hidden': 'true' }))));
    }

    form.replaceChildren();
    for (const group of SETTING_GROUPS) {
      const fields = SETTING_FIELDS.filter((f) => f.group === group.id);
      const isTwoCol = group.id === 'contact' || group.id === 'availability';
      form.append(h('section', {
        id: `settings-group-${group.id}`,
        class: `dashboard-card settings-card ${group.isPublic ? 'is-public' : 'is-private'}`,
        'aria-labelledby': `settings-head-${group.id}`,
      },
      h('header', { class: 'settings-card-head' },
        h('div', { class: 'settings-card-title-wrap' },
          h('span', { class: `settings-card-ico ${group.isPublic ? 'is-public' : 'is-private'}`, 'aria-hidden': 'true' }, groupIcon(group.id)),
          h('div', {},
            h('h3', { id: `settings-head-${group.id}` }, group.title),
            group.description ? h('p', {}, group.description) : null)),
        visibilityPill(group.isPublic)),
      h('div', { class: `settings-fields${isTwoCol ? ' is-grid-2' : ''}` },
        ...fields.map((field) => {
          const id = `setting-${field.key}`;
          const spanFull = field.key === 'cv_url';
          return h('div', { class: `field${spanFull ? ' is-span-2' : ''}` },
            h('div', { class: 'label-row' },
              h('label', { class: 'label', for: id }, field.label, field.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
              field.max ? h('span', { class: 'counter', id: `${id}-count` }) : null),
            fieldControl(field),
            field.help ? h('p', { class: 'hint', id: `${id}-help` }, field.help) : null,
            h('p', { class: 'field-error', id: `${id}-error`, hidden: true }));
        }))));
    }

    form.append(h('div', { class: 'editor-save-bar settings-save-bar', role: 'region', 'aria-label': 'Save settings', hidden: true },
      h('span', { id: 'settingsDirty', class: 'save-bar-state', 'aria-live': 'polite' }, 'All settings saved'),
      h('div', { class: 'save-bar-actions' },
        h('button', { id: 'resetSettingsBtn', class: 'btn btn-outline', type: 'button', onclick: () => fill(baseline) }, 'Discard changes'),
        h('button', { id: 'saveSettingsBtn', class: 'btn btn-default', type: 'submit' }, 'Save settings'))));
    setupScrollSpy();
  }

  function updateCounters() {
    for (const field of SETTING_FIELDS) {
      const counter = document.getElementById(`setting-${field.key}-count`);
      if (!counter) continue;
      const length = (input(field.key).value || '').trim().length;
      counter.textContent = `${length}/${field.max}`;
      counter.dataset.state = length > field.max ? 'over' : length >= field.max * 0.9 ? 'near' : 'ok';
    }
    const changed = changedFields();
    const dirty = changed.length > 0;
    const dirtyGroups = new Set(changed.map((f) => f.group));
    if (nav) {
      for (const dot of $$('.settings-nav-dirty', nav)) {
        dot.hidden = !dirtyGroups.has(dot.dataset.dirtyFor);
      }
    }
    const saveBar = $('.settings-save-bar', form);
    if (saveBar) saveBar.hidden = !dirty;
    const state = $('#settingsDirty');
    if (state) {
      state.textContent = dirty
        ? `${changed.length} unsaved change${changed.length === 1 ? '' : 's'}`
        : 'All settings saved';
      state.dataset.state = dirty ? 'dirty' : 'clean';
    }
    const resetBtn = $('#resetSettingsBtn');
    if (resetBtn) resetBtn.disabled = !dirty;
  }

  function fill(values) {
    for (const field of SETTING_FIELDS) {
      input(field.key).value = values[field.key] ?? '';
      setError(field.key, '');
    }
    updateCounters();
  }

  function setError(key, message) {
    const box = errorBox(key);
    box.textContent = message || '';
    box.hidden = !message;
    if (message) input(key).setAttribute('aria-invalid', 'true'); else input(key).removeAttribute('aria-invalid');
  }

  async function load({ quiet = false } = {}) {
    if (isDirty()) return; // never overwrite what is being typed
    if (!form.children.length) build();
    if (!quiet) {
      stateBox.replaceChildren(stateBlock({ kind: 'loading', title: 'Loading settings…' }));
      if (layout) layout.hidden = true;
    }
    try {
      const rows = await run(() => client.from(TABLE).select('key, value, is_public')
        .in('key', SETTING_FIELDS.map((f) => f.key)));
      baseline = Object.fromEntries((rows || []).map((row) => [row.key, row.value]));
      loaded = true;
      fill(baseline);
      stateBox.replaceChildren();
      if (layout) layout.hidden = false;
    } catch (error) {
      console.error('Settings query failed', error);
      stateBox.replaceChildren(stateBlock({
        kind: 'error', title: 'Could not load settings', message: error.message,
        action: { label: 'Try again', onClick: () => load() },
      }));
    }
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const raw = current();
    const next = {};
    let firstBad = null;
    for (const field of SETTING_FIELDS) {
      const { error, value } = validateSetting(field, raw[field.key]);
      setError(field.key, error);
      if (error && !firstBad) firstBad = field.key;
      next[field.key] = value;
    }
    if (firstBad) {
      const badField = SETTING_FIELDS.find((f) => f.key === firstBad);
      if (badField) setActiveNav(badField.group);
      input(firstBad).focus();
      toast('Fix the highlighted settings before saving.', { kind: 'error' });
      return;
    }

    const before = normalized(baseline);
    const changed = SETTING_FIELDS.filter((f) => next[f.key] !== before[f.key]);
    if (!changed.length) {
      toast('No changes to save.', { kind: 'info' });
      return;
    }

    saving = true;
    const button = $('#saveSettingsBtn');
    setBusy(button, true, 'Saving…');
    try {
      // One request, one transaction. is_public comes from the schema, never from the form.
      await run(() => client.from(TABLE).upsert(
        changed.map((f) => ({ key: f.key, value: next[f.key], is_public: f.isPublic })),
        { onConflict: 'key' },
      ).select('key'));
      baseline = { ...baseline, ...next };
      fill(baseline);
      toast(`Saved ${changed.length} setting${changed.length === 1 ? '' : 's'}.`, { kind: 'success' });
    } catch (error) {
      console.error('Settings save failed', error);
      toast(`Could not save settings. ${error.message}`, { kind: 'error' });
    } finally {
      saving = false;
      setBusy(button, false);
      updateCounters();
    }
  }

  form.addEventListener('submit', save);
  form.addEventListener('input', updateCounters);

  return { load, isLoaded: () => loaded };
}
