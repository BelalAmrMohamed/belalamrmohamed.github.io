// Activity tab: read-only view of the audit log (admin-only RPC, keyset paging).

import { $, $$, h, formatDateTime, timeAgo } from './dom.js';
import { client, run } from './api.js';
import { stateBlock, setBusy } from './ui.js';

const PAGE = 30;
const SVG_NS = 'http://www.w3.org/2000/svg';

const ENTITY_LABEL = {
  project: 'Project',
  setting: 'Setting',
  admin: 'Admin',
  component: 'UI Component',
  mcp_token: 'MCP Token',
};

const ACTION_ICONS = {
  insert: '<path d="M12 5v14M5 12h14"/>',
  update: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  delete: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  reorder: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  add_admin: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  remove_admin: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6"/>',
};

function actionIcon(action) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ACTION_ICONS[action] || '<circle cx="12" cy="12" r="3"/>';
  return svg;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
function dayKey(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString());
  const key = dayKey(iso);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return dayFormat.format(d);
}

function describe(row) {
  const label = row.entity_label ? `“${row.entity_label}”` : '';
  switch (`${row.entity}:${row.action}`) {
    case 'project:insert': return `added project ${label}`;
    case 'project:update': return `edited project ${label}`;
    case 'project:delete': return `deleted project ${label}`;
    case 'project:reorder': return `reordered projects (${row.changes?.moved ?? '?'} moved)`;
    case 'component:insert': return `added component ${label}`;
    case 'component:update': return `updated component ${label}`;
    case 'component:delete': return `deleted file from component ${label}`;
    case 'mcp_token:insert': return `created MCP token ${label}`;
    case 'mcp_token:update': return `revoked MCP token ${label}`;
    case 'setting:insert': return `created setting ${label}`;
    case 'setting:update': return `changed setting ${label}`;
    case 'setting:delete': return `deleted setting ${label}`;
    case 'admin:add_admin': return `added admin ${row.entity_label}`;
    case 'admin:remove_admin': return `removed admin ${row.entity_label}`;
    default: return `${row.action} ${ENTITY_LABEL[row.entity] || row.entity} ${label}`.trim();
  }
}

const show = (value) => {
  if (value === null || value === undefined || value === '') return '(empty)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
};

function details(row) {
  const changes = row.changes && typeof row.changes === 'object' ? Object.entries(row.changes) : [];
  if (!changes.length || row.action === 'reorder') return null;
  const count = row.action === 'update' ? changes.length : Math.min(changes.length, 8);
  const body = row.action === 'update'
    ? h('ul', { class: 'diff-list' }, changes.map(([field, change]) => h('li', { class: 'diff-row' },
      h('code', { class: 'diff-field' }, field),
      h('span', { class: 'diff-values' },
        h('del', {}, show(change?.from)),
        h('span', { class: 'diff-arrow', 'aria-hidden': 'true' }, '→'),
        h('ins', {}, show(change?.to))))))
    : h('ul', { class: 'diff-list' }, changes.slice(0, 8).map(([field, value]) => h('li', { class: 'diff-row' },
      h('code', { class: 'diff-field' }, field),
      h('span', { class: 'diff-val' }, show(value)))));
  return h('details', { class: 'activity-details' },
    h('summary', {}, `${row.action === 'update' ? 'View changes' : 'Details'} (${count})`),
    body);
}

function activitySkeleton(count = 5) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    frag.append(h('li', { class: 'activity-item activity-sk', 'aria-hidden': 'true' },
      h('span', { class: 'sk-block activity-sk-ico' }),
      h('div', { class: 'activity-sk-body' },
        h('span', { class: 'sk-block activity-sk-line', style: `width:${55 + (i % 3) * 14}%` }),
        h('span', { class: 'sk-block activity-sk-meta', style: `width:${22 + (i % 2) * 10}%` })),
      h('span', { class: 'sk-block activity-sk-time' })));
  }
  return frag;
}

export function initActivity() {
  const list = $('#activityList');
  const feedCard = $('#activityFeedCard');
  const stateBox = $('#activityState');
  const more = $('#activityMoreBtn');
  const filter = $('#activityFilter');
  const pills = $('#activityPills');
  const countEl = $('#activityCount');
  let lastId = null;
  let lastDay = null;
  let totalShown = 0;
  let loading = false;

  const syncPills = () => {
    if (!pills) return;
    for (const btn of $$('.activity-pill', pills)) {
      const active = btn.dataset.entity === filter.value;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  };

  function renderRows(rows) {
    for (const row of rows) {
      const key = dayKey(row.created_at);
      if (key !== lastDay) {
        lastDay = key;
        list.append(h('li', { class: 'activity-day', role: 'presentation' },
          h('span', {}, dayLabel(row.created_at))));
      }
      const extra = details(row);
      const entityLabel = ENTITY_LABEL[row.entity] || row.entity;
      list.append(h('li', { class: 'activity-item', dataset: { action: row.action, entity: row.entity } },
        h('div', { class: 'activity-row' },
          h('span', { class: 'activity-action', 'aria-hidden': 'true' }, actionIcon(row.action)),
          h('div', { class: 'activity-body' },
            h('div', { class: 'activity-head' },
              h('span', { class: 'activity-text' },
                h('strong', {}, row.actor_email), ' ', describe(row)),
              h('time', { datetime: row.created_at, title: formatDateTime(row.created_at) }, timeAgo(row.created_at))),
            h('div', { class: 'activity-meta' },
              h('span', { class: `activity-entity entity-${row.entity}` }, entityLabel),
              row.actor_email ? h('span', { class: 'activity-stamp' }, formatDateTime(row.created_at)) : null),
            extra))));
    }
    totalShown += rows.length;
    if (countEl) countEl.textContent = totalShown ? `${totalShown} event${totalShown === 1 ? '' : 's'}` : '';
  }

  async function load({ append = false } = {}) {
    if (loading) return;
    loading = true;
    syncPills();
    if (!append) {
      lastId = null;
      lastDay = null;
      totalShown = 0;
      if (countEl) countEl.textContent = '';
      list.replaceChildren(activitySkeleton(5));
      if (feedCard) feedCard.hidden = false;
      more.hidden = true;
      stateBox.replaceChildren();
    } else {
      setBusy(more, true, 'Loading…');
    }
    try {
      const rows = (await run(() => client.rpc('admin_list_activity', {
        p_limit: PAGE, p_before: lastId, p_entity: filter.value || null,
      }))) || [];
      if (!append) list.replaceChildren();
      stateBox.replaceChildren();
      if (!rows.length && !append) {
        if (feedCard) feedCard.hidden = true;
        stateBox.replaceChildren(stateBlock({
          kind: 'empty', title: 'No activity yet',
          message: filter.value
            ? 'No events match this filter yet. Try switching back to Everything.'
            : 'Changes to projects, settings and admins will be listed here.',
        }));
      } else {
        if (feedCard) feedCard.hidden = false;
        renderRows(rows);
      }
      if (rows.length) lastId = rows[rows.length - 1].id;
      more.hidden = rows.length < PAGE;
    } catch (error) {
      console.error('Activity load failed', error);
      if (!append && feedCard) feedCard.hidden = true;
      stateBox.replaceChildren(stateBlock({
        kind: 'error', title: 'Could not load activity', message: error.message,
        action: { label: 'Try again', onClick: () => load({ append }) },
      }));
    } finally {
      loading = false;
      setBusy(more, false);
    }
  }

  if (pills) {
    pills.addEventListener('click', (event) => {
      const btn = event.target.closest('.activity-pill');
      if (!btn) return;
      const next = btn.dataset.entity || '';
      if (filter.value === next) return;
      filter.value = next;
      load();
    });
  }
  filter.addEventListener('change', () => load());
  $('#activityRefreshBtn').addEventListener('click', () => load());
  more.addEventListener('click', () => load({ append: true }));

  return { load };
}
