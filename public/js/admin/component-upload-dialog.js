// The ZIP upload dialog: progress steps, a review of the changes with a live preview, then the result.
import { h } from './dom.js';
import { FORMATS, PREVIEW_FILE, previewDocument } from '../site/component-model.js';

const STEPS = { read: 'Reading the ZIP', compare: 'Comparing with your site', preview: 'Building the preview', cover: 'Uploading the cover', save: 'Saving' };
const MARKS = { added: '+', changed: '~', removed: '−', same: '=' };

function frameFor(variant) {
  const doc = previewDocument({ format: variant.format, files: [...variant.files, { path: PREVIEW_FILE, source: variant.preview, is_entry: false }] });
  const frame = h('iframe', { class: 'upload-frame', title: `${FORMATS[variant.format].label} preview`, sandbox: 'allow-scripts', referrerpolicy: 'no-referrer' });
  frame.srcdoc = doc;
  return frame;
}

export function openUploadDialog(file) {
  const opener = document.activeElement;
  const items = Object.entries(STEPS).map(([key, label]) => h('li', { dataset: { key } }, label));
  const heading = h('h2', { id: 'uploadTitle' }, 'Uploading');
  const status = h('p', { role: 'status' }, `${file.name}, ${Math.max(1, Math.round(file.size / 1024))} KB`);
  const progress = h('ol', { class: 'upload-steps' }, items);
  const content = h('div', { class: 'upload-review' });
  const actions = h('div', { class: 'modal-actions' });
  const dialog = h('dialog', { class: 'modal upload-modal', 'aria-labelledby': 'uploadTitle' },
    h('div', { class: 'modal-body' }, heading, status, progress, content), actions);

  let locked = true; // Esc must not hide work that is still running.
  let answer = null;
  dialog.addEventListener('cancel', (e) => { if (locked) e.preventDefault(); });
  dialog.addEventListener('close', () => {
    answer?.(false);
    if (locked) { dialog.showModal(); return; } // a second Esc closes despite preventDefault
    dialog.remove();
    if (opener?.isConnected) opener.focus();
  });
  document.body.append(dialog);
  dialog.showModal();

  const button = (label, kind, onclick) => h('button', { class: `btn ${kind}`, type: 'button', onclick }, label);
  const mark = (key) => {
    let passed = true;
    for (const li of items) {
      if (li.dataset.key === key) passed = false;
      li.dataset.state = li.dataset.key === key ? 'active' : passed ? 'done' : 'todo';
    }
  };
  const finish = (title, message, state) => {
    locked = false;
    dialog.dataset.state = state;
    heading.textContent = title;
    status.textContent = message;
    content.replaceChildren();
    const close = button('Close', 'btn-default', () => dialog.close());
    actions.replaceChildren(close);
    if (!dialog.open) dialog.showModal();
    close.focus();
  };

  return {
    step(key) {
      locked = true;
      heading.textContent = STEPS[key];
      mark(key);
      content.replaceChildren();
      actions.replaceChildren();
    },
    review({ plan, project, diff, warnings }) {
      locked = false;
      heading.textContent = project ? `Update ${project.title}?` : `Add ${plan.title}?`;
      status.textContent = !project ? 'It will be saved as a draft.' : project.is_published ? 'It is published, so changes go live immediately.' : 'It stays a draft.';
      progress.hidden = true;

      const host = h('div', {}, frameFor(plan.variants[0]));
      const tabs = plan.variants.length > 1 ? h('div', { class: 'upload-tabs' }, plan.variants.map((v, i) => {
        const tab = button(FORMATS[v.format].label, 'btn-outline btn-sm', () => {
          host.replaceChildren(frameFor(v));
          for (const other of tabs.children) other.setAttribute('aria-pressed', String(other === tab));
        });
        tab.setAttribute('aria-pressed', String(i === 0));
        return tab;
      })) : null;

      const lists = diff.formats.map((f) => h('details', { open: f.files.some((x) => x.status === 'removed') },
        h('summary', {}, `${FORMATS[f.format].label}: ${f.isNew ? 'new format' : Object.keys(MARKS).map((s) => [f.files.filter((x) => x.status === s).length, s]).filter(([n]) => n).map(([n, s]) => `${n} ${s === 'same' ? 'unchanged' : s}`).join(', ')}`),
        h('ul', { class: 'upload-files' }, f.files.map((x) => h('li', { dataset: { status: x.status } }, h('span', { 'aria-label': x.status }, MARKS[x.status]), x.path)))));
      const notes = [...warnings, ...diff.untouched.map((f) => `${FORMATS[f].label} is not in the ZIP and stays as it is.`)];
      if (plan.coverVideo && plan.cover) {
        notes.unshift(`Cover: ${plan.coverVideo.name} (${(plan.coverVideo.bytes.length / 1048576).toFixed(2)} MB) + ${plan.cover.name} poster.`);
      } else if (plan.coverVideo) {
        notes.unshift(`Cover: ${plan.coverVideo.name} (${(plan.coverVideo.bytes.length / 1048576).toFixed(2)} MB) — poster cover.png will be generated automatically.`);
      } else if (plan.cover) {
        notes.unshift(`Cover: ${plan.cover.name} (image only).`);
      }
      if (project && plan.fields.title && plan.fields.title !== project.title) notes.unshift(`Title changes to "${plan.fields.title}".`);
      content.replaceChildren(...[tabs, host, ...lists, ...notes.map((n) => h('p', { class: 'upload-note' }, n))].filter(Boolean));

      return new Promise((resolve) => {
        answer = resolve;
        const confirm = button(project ? 'Update component' : 'Add draft', 'btn-default', () => {
          answer = null;
          locked = true;
          progress.hidden = false;
          resolve(true);
        });
        const cancel = button('Cancel', 'btn-outline', () => dialog.close());
        actions.replaceChildren(cancel, confirm);
        cancel.focus();
      });
    },
    done(message) {
      for (const li of items) li.dataset.state = 'done';
      finish('Upload complete', message, 'done');
    },
    fail(message) {
      progress.hidden = false;
      const active = items.find((li) => li.dataset.state === 'active');
      if (active) active.dataset.state = 'failed';
      finish('Upload failed', message, 'failed');
    },
  };
}

// Lets a ZIP be dropped anywhere on `zone`; `enabled` says whether uploading is offered right now.
export function acceptZipDrop(zone, { enabled, onFile }) {
  let depth = 0;
  const wants = (e) => enabled() && [...(e.dataTransfer?.types || [])].includes('Files');
  const set = (on) => { if (!on) depth = 0; zone.classList.toggle('is-zip-over', on); };
  zone.addEventListener('dragenter', (e) => { if (wants(e)) { e.preventDefault(); depth += 1; set(true); } });
  zone.addEventListener('dragover', (e) => { if (wants(e)) e.preventDefault(); });
  zone.addEventListener('dragleave', (e) => { if (wants(e) && --depth <= 0) set(false); });
  zone.addEventListener('drop', (e) => {
    if (!wants(e)) return;
    e.preventDefault();
    set(false);
    const file = [...e.dataTransfer.files].find((f) => /\.zip$/i.test(f.name));
    onFile(file || null);
  });
}
