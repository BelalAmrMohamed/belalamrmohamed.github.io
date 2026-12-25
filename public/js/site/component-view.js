// /component-view?slug=<slug>&format=<format>: one component filling the window.
// The component stays in a sandboxed frame (sandbox="allow-scripts", no allow-same-origin),
// so it never runs with this site's origin.
import { getClient, fetchComponentVariants } from './portfolio-repo.js';
import { isValidSlug, itemUrl } from './item-path.js';
import { FORMATS, orderVariants, previewDocument } from './component-model.js';

const status = document.getElementById('cvStatus');
const main = document.getElementById('cvMain');
const fabWrap = document.getElementById('cvFabWrap');
const fab = document.getElementById('cvFab');
const tooltip = document.getElementById('cvTooltip');
const params = new URLSearchParams(window.location.search);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

let pinned = false;
let open = false;
let closeTimer = 0;

function clearCloseTimer() {
  if (closeTimer) {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  }
}

function setOpen(next, { pin = pinned } = {}) {
  clearCloseTimer();
  open = next;
  pinned = next ? pin : false;
  tooltip.hidden = !next;
  fab.setAttribute('aria-expanded', String(next));
  fab.classList.toggle('is-pinned', pinned);
}

function scheduleClose() {
  clearCloseTimer();
  if (pinned) return;
  closeTimer = window.setTimeout(() => {
    if (!pinned) setOpen(false);
  }, 180);
}

function bindTooltipControls() {
  fabWrap.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    clearCloseTimer();
    if (!open) setOpen(true, { pin: false });
  });

  fabWrap.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return;
    if (!pinned && !fabWrap.contains(document.activeElement)) scheduleClose();
  });

  fab.addEventListener('click', () => {
    if (open && pinned) setOpen(false, { pin: false });
    else setOpen(true, { pin: true });
  });

  fabWrap.addEventListener('focusin', (event) => {
    clearCloseTimer();
    if (event.target.matches(':focus-visible') && !open) setOpen(true, { pin: false });
  });

  fabWrap.addEventListener('focusout', (event) => {
    if (!pinned && !fabWrap.contains(event.relatedTarget) && !fabWrap.matches(':hover')) {
      setOpen(false, { pin: false });
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (open && !fabWrap.contains(event.target)) setOpen(false, { pin: false });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false, { pin: false });
      fab.focus();
    }
  });
}

function renderFallbackTooltip(message) {
  tooltip.replaceChildren();
  const body = el('p', 'cv-tooltip__summary', message);
  const actions = el('div', 'cv-tooltip__actions');
  const back = el('a', 'cv-tooltip__btn cv-tooltip__btn--primary', 'Back to UI Components');
  back.href = '/ui-components';
  actions.append(back);
  tooltip.append(body, actions);
}

function renderTooltip(data, previewable, activeFormat, onFormatChange) {
  tooltip.replaceChildren();

  const header = el('div', 'cv-tooltip__header');
  const title = el('h1', 'cv-tooltip__title', data.title);
  header.append(title);
  if (data.category) {
    header.append(el('span', 'cv-tooltip__badge', data.category));
  }
  tooltip.append(header);

  if (data.summary) {
    tooltip.append(el('p', 'cv-tooltip__summary', data.summary));
  }

  if (previewable.length > 1) {
    const switcher = el('div', 'cv-tooltip__formats');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Component format');

    const buttons = previewable.map(({ variant }) => {
      const label = FORMATS[variant.format]?.label || variant.format;
      const btn = el('button', 'cv-tooltip__format', label);
      btn.type = 'button';
      btn.dataset.format = variant.format;
      btn.setAttribute('aria-pressed', String(variant.format === activeFormat));
      btn.addEventListener('click', () => {
        onFormatChange(variant.format);
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === variant.format)));
      });
      return btn;
    });

    switcher.append(...buttons);
    tooltip.append(switcher);
  }

  const actions = el('div', 'cv-tooltip__actions');
  const back = el('a', 'cv-tooltip__btn', '← UI Components');
  back.href = '/ui-components';
  actions.append(back);

  const pageUrl = itemUrl(data);
  if (pageUrl) {
    const detail = el('a', 'cv-tooltip__btn cv-tooltip__btn--primary', 'View page');
    detail.href = pageUrl;
    actions.append(detail);
  }

  tooltip.append(actions);
}

// The button can sit on top of parts of a component, so it can be dragged (or moved with the arrow keys).
const POSITION_KEY = 'belal.cvFab';
const MARGIN = 8;
let position = null; // left/top as fractions of the free space, so it survives window resizes

function place(left, top) {
  const maxLeft = Math.max(1, window.innerWidth - fabWrap.offsetWidth - MARGIN * 2);
  const maxTop = Math.max(1, window.innerHeight - fab.offsetHeight - MARGIN * 2);
  const x = Math.min(Math.max(left - MARGIN, 0), maxLeft);
  const y = Math.min(Math.max(top - MARGIN, 0), maxTop);
  position = { x: x / maxLeft, y: y / maxTop };
  Object.assign(fabWrap.style, { left: `${x + MARGIN}px`, top: `${y + MARGIN}px`, bottom: 'auto' });
  // Open the card toward the middle of the window so it stays on screen.
  fabWrap.dataset.x = x > maxLeft / 2 ? 'end' : 'start';
  fabWrap.dataset.y = y < maxTop / 2 ? 'top' : 'bottom';
}

function restore(saved) {
  place(MARGIN + saved.x * (window.innerWidth - fabWrap.offsetWidth - MARGIN * 2), MARGIN + saved.y * (window.innerHeight - fab.offsetHeight - MARGIN * 2));
}

function savePosition() {
  try { localStorage.setItem(POSITION_KEY, JSON.stringify(position)); } catch { /* storage may be blocked */ }
}

function bindDrag() {
  let drag = null;
  let dragged = false;

  fab.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const box = fab.getBoundingClientRect();
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left: box.left, top: box.top };
    dragged = false;
    fab.setPointerCapture(event.pointerId); // keeps the drag alive over the preview frame
  });
  fab.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!dragged && Math.hypot(dx, dy) < 6) return; // a shaky click is still a click
    if (!dragged) {
      dragged = true;
      fab.classList.add('is-dragging');
      setOpen(false, { pin: false });
    }
    place(drag.left + dx, drag.top + dy);
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    fab.classList.remove('is-dragging');
    if (dragged) savePosition();
  };
  fab.addEventListener('pointerup', end);
  fab.addEventListener('pointercancel', end);
  // Registered before the tooltip's click handler, so a drag does not also open the card.
  fab.addEventListener('click', (event) => {
    if (dragged && event.detail > 0) event.stopImmediatePropagation();
    dragged = false;
  });
  fab.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
    if (!step) return;
    event.preventDefault();
    const box = fab.getBoundingClientRect();
    place(box.left + step[0], box.top + step[1]);
    savePosition();
  });
  window.addEventListener('resize', () => { if (position) restore(position); });

  try {
    const saved = JSON.parse(localStorage.getItem(POSITION_KEY));
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) restore(saved);
  } catch { /* keep the default corner */ }
  fab.title = 'Drag to move';
}

bindDrag();
bindTooltipControls();

async function load() {
  const slug = params.get('slug');
  if (!isValidSlug(slug)) {
    status.textContent = 'Component not found.';
    renderFallbackTooltip('This component link is invalid.');
    return;
  }

  const client = await getClient();
  const { data, error } = await client
    .from('portfolio_projects')
    .select('id, title, summary, category, slug, work_type')
    .eq('work_type', 'ui_component')
    .eq('slug', slug)
    .eq('is_published', true)
    .neq('status', 'archived')
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    status.textContent = 'Component not found.';
    renderFallbackTooltip('This component could not be found.');
    return;
  }

  const variants = orderVariants((await fetchComponentVariants([data.id]))[data.id] || []);
  const previewable = variants
    .map((variant) => ({ variant, doc: previewDocument(variant) }))
    .filter((entry) => Boolean(entry.doc));

  if (!previewable.length) {
    status.textContent = 'This component has no preview.';
    renderFallbackTooltip('This component has no live preview yet.');
    return;
  }

  const wantedFormat = params.get('format');
  let active = previewable.find((entry) => entry.variant.format === wantedFormat) || previewable[0];

  document.title = `${data.title} | Belal Amr`;
  const frame = document.createElement('iframe');
  frame.className = 'cv-frame';
  frame.setAttribute('sandbox', 'allow-scripts'); // deliberately NOT allow-same-origin
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = data.title;
  frame.srcdoc = active.doc;
  main.appendChild(frame);
  status.hidden = true;

  renderTooltip(data, previewable, active.variant.format, (nextFormat) => {
    const next = previewable.find((entry) => entry.variant.format === nextFormat);
    if (!next || next === active) return;
    active = next;
    frame.srcdoc = next.doc;
    const nextParams = new URLSearchParams(window.location.search);
    nextParams.set('format', next.variant.format);
    window.history.replaceState(null, '', `${window.location.pathname}?${nextParams.toString()}`);
  });
}

load().catch((error) => {
  console.error('Failed to load component', error);
  status.textContent = 'This component is temporarily unavailable. Please try again later.';
  renderFallbackTooltip('This component is temporarily unavailable.');
});
