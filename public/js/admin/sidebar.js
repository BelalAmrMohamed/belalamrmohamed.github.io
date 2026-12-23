// Dashboard sidebar: expanded (resizable), collapsed or expand-on-hover on desktop;
// a drawer at 800px and below.
import { $, $$ } from './dom.js';

const KEY = 'belal-admin-sidebar';
const MIN = 200;
const MAX = 360;

export function initSidebar() {
  const shell = $('.dashboard-shell');
  const side = $('#dashSide');
  const control = $('#sideControl');
  const menu = $('#sideMenu');
  const options = $$('[data-side-mode]');
  const handle = $('#sideResize');
  const opener = $('#sideOpen');
  const backdrop = $('#sideBackdrop');
  const badge = $('#testimonialBadge');
  const drawerQuery = window.matchMedia('(max-width: 800px)');

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage blocked or corrupt */ }
  const clamp = (n) => Math.min(MAX, Math.max(MIN, Math.round(n)));
  let width = clamp(Number(saved.width) || 224);
  // `collapsed` is what the previous version stored.
  let mode = ['expanded', 'collapsed', 'hover'].includes(saved.mode) ? saved.mode : saved.collapsed ? 'collapsed' : 'expanded';
  let peek = false; // hover mode: temporarily open over the content
  const isRail = () => mode === 'collapsed' || (mode === 'hover' && !peek);

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ width, mode })); } catch { /* not remembered */ }
  };

  function labelButtons() {
    const rail = isRail() && !drawerQuery.matches;
    $$('.nav-btn').forEach((button) => {
      let label = button.querySelector('.nav-label').textContent.trim();
      if (button.contains(badge) && !badge.hidden) label += `, ${badge.textContent.trim()} pending`;
      if (rail) {
        button.title = label;
        button.setAttribute('aria-label', label);
      } else {
        button.removeAttribute('title');
        button.removeAttribute('aria-label');
      }
    });
  }

  function render() {
    shell.classList.toggle('is-narrow', mode !== 'expanded');
    shell.classList.toggle('is-rail', isRail());
    shell.classList.toggle('is-peek', mode === 'hover' && peek);
    shell.style.setProperty('--side-w', `${width}px`);
    options.forEach((option) => option.setAttribute('aria-checked', String(option.dataset.sideMode === mode)));
    handle.setAttribute('aria-valuenow', String(width));
    labelButtons();
  }

  function setMode(next) {
    mode = next;
    peek = false;
    render();
    save();
  }

  // ---- desktop: control menu ----
  function setMenu(open, { restoreFocus = false } = {}) {
    menu.hidden = !open;
    control.setAttribute('aria-expanded', String(open));
    if (open) options.find((option) => option.dataset.sideMode === mode).focus();
    else if (restoreFocus) control.focus();
  }
  control.addEventListener('click', () => setMenu(menu.hidden));
  options.forEach((option) => option.addEventListener('click', () => {
    setMenu(false, { restoreFocus: true });
    setMode(option.dataset.sideMode);
  }));
  menu.addEventListener('keydown', (event) => {
    const at = options.indexOf(document.activeElement);
    const next = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: options.length - 1 }[event.key];
    if (event.key === 'Escape') { event.preventDefault(); setMenu(false, { restoreFocus: true }); }
    else if (event.key === 'Tab') setMenu(false);
    else if (next !== undefined) { event.preventDefault(); options[(next + options.length) % options.length].focus(); }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !event.target.closest('.side-control')) setMenu(false);
  });

  // Ctrl/Cmd+B switches between expanded and collapsed.
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.code !== 'KeyB') return;
    if (drawerQuery.matches || !side.offsetParent || event.target.closest('input, textarea, select, [contenteditable], dialog')) return;
    event.preventDefault();
    setMode(mode === 'expanded' ? 'collapsed' : 'expanded');
  });

  // ---- desktop: expand on hover (and on keyboard focus) ----
  function setPeek(on) {
    if (mode !== 'hover' || drawerQuery.matches || peek === on) return;
    peek = on;
    if (!on) setMenu(false);
    render();
  }
  side.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') setPeek(true); });
  side.addEventListener('pointerleave', () => { if (!side.querySelector(':focus-visible')) setPeek(false); });
  side.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) setPeek(true); });
  side.addEventListener('focusout', (event) => {
    if (!side.contains(event.relatedTarget) && !side.matches(':hover')) setPeek(false);
  });

  // ---- desktop: resize ----
  handle.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    event.preventDefault();
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add('side-resizing');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    width = clamp(event.clientX - side.getBoundingClientRect().left);
    render();
  });
  handle.addEventListener('lostpointercapture', () => {
    document.body.classList.remove('side-resizing');
    save();
  });
  handle.addEventListener('keydown', (event) => {
    const next = { ArrowLeft: width - 10, ArrowRight: width + 10, Home: MIN, End: MAX }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    width = clamp(next);
    render();
    save();
  });

  // ---- phones: off-canvas drawer ----
  const isOpen = () => side.classList.contains('is-open');
  const background = () => [$('#mainArea'), $('[data-admin-header]'), $('.skip-link'), opener];

  function setDrawer(open, { restoreFocus = true } = {}) {
    if (open === isOpen()) return;
    side.classList.toggle('is-open', open);
    backdrop.hidden = !open;
    document.body.classList.toggle('side-open-lock', open);
    opener.setAttribute('aria-expanded', String(open));
    background().forEach((node) => { node.inert = open; });
    if (open) {
      side.setAttribute('role', 'dialog');
      side.setAttribute('aria-modal', 'true');
      side.setAttribute('aria-label', 'Dashboard menu');
      ($('.nav-btn[aria-current="page"]') || $('.nav-btn')).focus();
    } else {
      ['role', 'aria-modal', 'aria-label'].forEach((name) => side.removeAttribute(name));
      if (restoreFocus) opener.focus();
    }
  }

  opener.addEventListener('click', () => {
    document.body.classList.remove('menu-is-open');
    $('.mobile-menu-toggle')?.classList.remove('is-clicked');
    setDrawer(true);
  });
  backdrop.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) { event.preventDefault(); setDrawer(false); }
  });
  $$('.nav-btn').forEach((button) => button.addEventListener('click', () => setDrawer(false)));
  drawerQuery.addEventListener('change', () => {
    setDrawer(false, { restoreFocus: false });
    setMenu(false);
    peek = false;
    render();
  });

  // The skip link must not change the hash: the hash selects the dashboard tab.
  $('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    $('#mainArea').focus();
  });

  new MutationObserver(labelButtons).observe(badge, { attributes: true, childList: true });
  render();
}
