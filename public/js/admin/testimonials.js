// Testimonials tab: review visitor submissions. RLS limits updates and deletes to admins.
import { $, $$, h, formatDateTime } from './dom.js';
import { client, run } from './api.js';
import { toast, confirmDialog, stateBlock, skeletonRows } from './ui.js';

const TABLE = 'portfolio_testimonials';

export function initTestimonials() {
  const list = $('#testimonialList');
  const state = $('#testimonialState');
  const badge = $('#testimonialBadge');
  const filters = $$('[data-tm-filter]');
  let rows = [];
  let filter = 'pending';

  function paintBadge(count) {
    badge.textContent = String(count);
    badge.hidden = !count;
    badge.setAttribute('aria-label', `${count} pending`);
  }

  async function count() {
    const { count: pending, error } = await client.from(TABLE).select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (!error) paintBadge(pending || 0);
  }

  function render() {
    filters.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tmFilter === filter)));
    const visible = rows.filter((r) => r.status === filter);
    state.replaceChildren();
    if (!visible.length) state.append(stateBlock({ kind: 'empty', title: `No ${filter} testimonials`, message: 'Submissions from the home page appear here.' }));
    list.replaceChildren(...visible.map(item));
    paintBadge(rows.filter((r) => r.status === 'pending').length);
  }

  function item(row) {
    const button = (label, onclick, cls = 'btn-outline') =>
      h('button', { class: `btn btn-sm ${cls}`, type: 'button', 'aria-label': `${label}: ${row.writer_name}`, onclick }, label);
    return h('li', { class: 'dashboard-card tm-admin-item' },
      h('strong', { dir: 'auto' }, row.writer_name),
      h('p', { class: 'hint' }, [row.relationship, formatDateTime(row.created_at)].filter(Boolean).join(', ')),
      h('p', { class: 'tm-admin-text', dir: 'auto' }, row.testimony),
      h('div', { class: 'image-buttons' },
        row.status !== 'approved' && button('Approve', () => setStatus(row, 'approved'), 'btn-default'),
        row.status !== 'rejected' && button('Reject', () => setStatus(row, 'rejected')),
        button('Delete', () => remove(row), 'btn-outline btn-danger-outline')));
  }

  async function setStatus(row, status) {
    try {
      const changed = await run(() => client.from(TABLE).update({ status }).eq('id', row.id).select('id'));
      if (!changed.length) throw new Error('Nothing was updated. Check your permission.');
      row.status = status;
      toast(status === 'approved' ? 'Testimonial approved.' : 'Testimonial rejected.', { kind: 'success' });
    } catch (e) {
      toast(`Could not update. ${e.message}`, { kind: 'error' });
    }
    render();
  }

  async function remove(row) {
    const ok = await confirmDialog({ title: 'Delete this testimonial?', message: `From ${row.writer_name}. This cannot be undone.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      const gone = await run(() => client.from(TABLE).delete().eq('id', row.id).select('id'));
      if (!gone.length) throw new Error('Nothing was deleted. Check your permission.');
      rows = rows.filter((r) => r.id !== row.id);
      toast('Testimonial deleted.', { kind: 'success' });
    } catch (e) {
      toast(`Could not delete. ${e.message}`, { kind: 'error' });
    }
    render();
  }

  async function load() {
    state.replaceChildren();
    list.replaceChildren(skeletonRows(3));
    try {
      rows = await run(() => client.from(TABLE).select('id, writer_name, testimony, relationship, status, created_at')
        .order('created_at', { ascending: false }).limit(500));
      render();
    } catch (e) {
      list.replaceChildren();
      state.append(stateBlock({ kind: 'error', title: 'Could not load testimonials', message: e.message, action: { label: 'Try again', onClick: load } }));
    }
  }

  filters.forEach((b) => b.addEventListener('click', () => { filter = b.dataset.tmFilter; render(); }));
  return { load, count };
}
