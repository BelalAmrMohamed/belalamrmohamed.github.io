// Shared dark preview dialog for /websites, /apps-tools and /graphic-designs:
// header with previous/next, arrow keys, swipe, backdrop close and focus return.
import { icon } from './icons.js';
import { t } from './i18n.js';

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function iconButton(name, label, onClick) {
  const b = el('button', 'pv-icon');
  b.appendChild(icon(name));
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

// render(item, body) fills the body and may return { step(direction) } so that
// arrows/swipe move inside the item (gallery) instead of between items.
export function createPreview(dialog, { render, showNav = true }) {
  let items = [];
  let index = 0;
  let trigger = null;
  let inner = null;

  const count = el('span', 'pv-count');
  const prev = iconButton('prev', t('pv.prev'), () => show(index - 1));
  const next = iconButton('next', t('pv.next'), () => show(index + 1));
  const close = iconButton('close', t('pv.close'), () => dialog.close());
  const bar = el('div', 'pv-bar');
  const nav = el('div', 'pv-nav');
  if (showNav) {
    nav.append(prev, count, next);
    bar.append(nav, close);
  } else {
    bar.style.justifyContent = 'flex-end';
    bar.append(close);
  }
  const body = el('div', 'pv-body');
  dialog.replaceChildren(bar, body);

  function updateLabels() {
    prev.setAttribute('aria-label', t('pv.prev'));
    next.setAttribute('aria-label', t('pv.next'));
    close.setAttribute('aria-label', t('pv.close'));
  }

  function show(to) {
    index = (to + items.length) % items.length;
    if (showNav) {
      count.textContent = `${index + 1} / ${items.length}`;
      nav.hidden = items.length < 2;
    }
    updateLabels();
    body.replaceChildren();
    inner = render(items[index], body) || null;
    body.scrollTop = 0;
  }

  function step(direction) {
    if (inner?.step && inner.step(direction) !== false) return;
    if (showNav && items.length > 1) show(index + direction);
  }

  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    body.replaceChildren();
    const back = trigger;
    if (back) setTimeout(() => back.focus({ preventScroll: true }), 0);
  });
  dialog.addEventListener('keydown', (e) => {
    // Close here: the mailto popup script in plugins.js otherwise swallows Escape.
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      dialog.close();
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const isRtl = document.documentElement.dir === 'rtl';
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    step(isRtl ? -delta : delta);
  });

  let start = null;
  body.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 && e.target.closest('[data-swipe]')
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  body.addEventListener('touchend', (e) => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  });

  return {
    open(list, at, from) {
      items = list;
      trigger = from;
      show(at);
      dialog.showModal();
      close.focus();
    },
  };
}
