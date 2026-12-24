// /ui-components: searchable catalog; 21st.dev-inspired dark showcase dialog with
// Preview/Code tabs, expand toggle, sandboxed iframe (sandbox="allow-scripts", no
// allow-same-origin), and source viewer (textContent only).
import { fetchWorks, fetchCoverUrls, fetchComponentVariants, safeUrl } from './portfolio-repo.js';
import { renderShell } from './shell.js';
import { icon } from './icons.js';
import { FORMATS, languageOf, orderFiles, orderVariants, downloadName, previewDocument, sourceFiles } from './component-model.js';
import { itemUrl } from './item-path.js';
import { t } from './i18n.js';

renderShell();

const status = document.getElementById('workStatus');
const grid = document.getElementById('cmpGrid');
const search = document.getElementById('cmpSearch');
const chipsBox = document.getElementById('cmpFormats');
let items = [];
let formatFilter = '';
let viewport = 'desktop'; // preview frame width; kept while browsing components
// Default device list of Chrome DevTools' device toolbar (CSS px, portrait unless the device is landscape).
const DEVICES = [
  ['iPhone SE', 375, 667], ['iPhone 16', 393, 852], ['iPhone 16 Pro Max', 440, 956],
  ['Pixel 9', 412, 924], ['Pixel 9 Pro', 427, 952], ['Pixel 10', 412, 924], ['Pixel 9 Pro Fold', 412, 922],
  ['Samsung Galaxy A55', 360, 800], ['Galaxy Z Fold 6', 412, 968],
  ['iPad Mini', 768, 1024], ['iPad Pro 13', 1032, 1376], ['Surface Pro 10', 960, 1440], ['Nest Hub Max', 1280, 800],
];
let device = 1; // what the Mobile button shows: iPhone 16 until another one is picked
let frameObserver = null;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

function visibleItems() {
  const q = search.value.trim().toLowerCase();
  return items.filter((it) =>
    (!formatFilter || it.variants.some((v) => v.format === formatFilter))
    && (!q || `${it.work.title} ${it.work.summary || ''} ${it.work.category || ''}`.toLowerCase().includes(q)));
}

function renderGrid() {
  const list = visibleItems();
  grid.replaceChildren(...list.map(card));
  status.textContent = list.length ? '' : (items.length ? t('page.components.no_match') : t('page.components.empty'));
}

// Cards without a cover show a scaled, inert render of the sandboxed preview, built when scrolled near.
const thumbSize = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const frame = target.firstElementChild;
    if (frame) frame.style.transform = `scale(${contentRect.width / 800})`;
  }
});
const thumbSeen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    thumbSeen.unobserve(target);
    const frame = el('iframe');
    frame.setAttribute('sandbox', 'allow-scripts'); // deliberately NOT allow-same-origin
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.title = '';
    frame.tabIndex = -1;
    frame.srcdoc = target.previewDoc;
    frame.style.transform = `scale(${target.clientWidth / 800})`;
    target.appendChild(frame);
    thumbSize.observe(target);
  }
}, { rootMargin: '200px' });

function livePreview(it, pic) {
  const doc = orderVariants(it.variants).map(previewDocument).find(Boolean);
  if (!doc) return;
  const box = el('div', 'cmp-thumb');
  box.inert = true;
  box.setAttribute('aria-hidden', 'true');
  box.previewDoc = doc;
  pic.appendChild(box);
  thumbSeen.observe(box);
}

function card(it) {
  const li = el('li', 'work-card');
  const open = el('button', 'work-card__open');
  open.type = 'button';
  open.setAttribute('aria-label', `Open component: ${it.work.title}`);
  const pic = el('div', 'work-card__pic');
  const img = safeUrl(it.work.cover_url, { allowRelative: true });
  if (img) {
    const i = el('img');
    i.src = img;
    i.alt = '';
    i.loading = 'lazy';
    i.addEventListener('error', () => { i.remove(); livePreview(it, pic); });
    pic.appendChild(i);
  } else {
    livePreview(it, pic);
  }
  const text = el('div', 'work-card__text');
  text.append(
    el('span', 'work-card__cat', it.variants.map((v) => FORMATS[v.format]?.label || v.format).join(' · ')),
    el('span', 'work-card__title', it.work.title)
  );
  open.append(pic, text);
  open.addEventListener('click', () => openDetail(it));
  li.appendChild(open);
  return li;
}

function renderChips() {
  const present = Object.keys(FORMATS).filter((f) => items.some((it) => it.variants.some((v) => v.format === f)));
  if (present.length < 2) { chipsBox.hidden = true; return; }
  const make = (value, label) => {
    const b = el('button', 'cmp-chip', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(formatFilter === value));
    b.addEventListener('click', () => { formatFilter = value; renderChips(); renderGrid(); });
    return b;
  };
  chipsBox.replaceChildren(make('', 'All'), ...present.map((f) => make(f, FORMATS[f].label)));
}

// ---- detail dialog (21st.dev-inspired dark showcase) -----------------------------------------
let dialog = null;
function openDetail(it) {
  dialog?.remove();
  dialog = el('dialog', 'cmp-showcase');
  dialog.setAttribute('aria-label', it.work.title);

  const shell = el('div', 'cmp-shell');
  const stage = el('div', 'cmp-stage');
  const side = el('aside', 'cmp-side');

  const close = closeButton('cmp-close');

  const title = el('h2', 'cmp-title', it.work.title);
  title.tabIndex = -1;

  const sideHead = el('div', 'cmp-side-head');
  const metaGroup = el('div', 'cmp-side-meta');
  metaGroup.append(el('span', 'cmp-eyebrow', 'UI Component'), title);
  sideHead.append(metaGroup, close);
  side.append(sideHead);
  if (it.work.summary) side.append(el('p', 'cmp-summary', it.work.summary));

  const formatSlot = el('div', 'cmp-side-section');
  const actionsSlot = el('div', 'cmp-side-section cmp-actions');
  const filesSlot = el('div', 'cmp-side-section');
  const depsSlot = el('div', 'cmp-side-section');

  side.append(formatSlot, actionsSlot, filesSlot, depsSlot);
  const footerLinks = el('div', 'cmp-side-links');
  const fullLink = el('a', 'cmp-fullpage-link', 'Open full page ');
  fullLink.appendChild(icon('external'));
  const pageUrl = itemUrl(it.work);
  const pageLink = el('a', 'cmp-fullpage-link', 'View page');
  if (pageUrl) pageLink.href = pageUrl;
  else pageLink.hidden = true;
  footerLinks.append(fullLink, pageLink);
  side.append(footerLinks);

  shell.append(stage, side);
  dialog.append(shell);
  document.body.appendChild(dialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { frameObserver?.disconnect(); dialog.remove(); dialog = null; });
  // Close here: the mailto popup script in plugins.js otherwise swallows Escape.
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    dialog.close();
  });

  showVariant({ stage, formatSlot, actionsSlot, filesSlot, depsSlot, fullLink, slug: it.work.slug }, orderVariants(it.variants), 0);
  dialog.showModal();
  title.focus();
}

function closeButton(cls) {
  const b = el('button', `cmp-icon-btn ${cls}`);
  b.type = 'button';
  b.setAttribute('aria-label', 'Close');
  b.appendChild(icon('close'));
  b.addEventListener('click', () => dialog.close());
  return b;
}

function showVariant(slots, variants, index) {
  const { stage, formatSlot, actionsSlot, filesSlot, depsSlot, fullLink, slug } = slots;
  frameObserver?.disconnect();
  const variant = variants[index];
  const files = orderFiles(sourceFiles(variant.files));
  let fileIndex = 0;
  let activeView = 'preview';
  let expanded = dialog?.classList.contains('is-expanded') || false;

  stage.replaceChildren();
  formatSlot.replaceChildren();
  actionsSlot.replaceChildren();
  filesSlot.replaceChildren();
  depsSlot.replaceChildren();

  if (variants.length > 1) {
    formatSlot.append(el('span', 'cmp-label', 'Format'));
    const tabs = el('div', 'cmp-chips');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Format');
    variants.forEach((v, i) => {
      const b = el('button', 'cmp-chip', FORMATS[v.format]?.label || v.format);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(i === index));
      b.addEventListener('click', () => showVariant(slots, variants, i));
      tabs.appendChild(b);
    });
    formatSlot.append(tabs);
  }

  const doc = previewDocument(variant, { thinScrollbars: true });
  if (!doc) activeView = 'code';
  fullLink.hidden = !doc || !slug;
  if (slug) fullLink.href = `/component-view?${new URLSearchParams({ slug, format: variant.format })}`;

  const bar = el('div', 'cmp-stage-bar');
  const viewTabs = el('div', 'cmp-seg');
  viewTabs.setAttribute('role', 'tablist');
  viewTabs.setAttribute('aria-label', 'View');
  const prevBtn = el('button', 'cmp-seg-btn', 'Preview');
  prevBtn.type = 'button';
  prevBtn.setAttribute('role', 'tab');
  prevBtn.disabled = !doc;
  const codeBtn = el('button', 'cmp-seg-btn', 'Code');
  codeBtn.type = 'button';
  codeBtn.setAttribute('role', 'tab');
  viewTabs.append(prevBtn, codeBtn);

  const expandBtn = el('button', 'cmp-icon-btn cmp-expand');
  expandBtn.type = 'button';
  const paintExpand = () => {
    const label = expanded ? 'Collapse preview' : 'Expand preview';
    expandBtn.replaceChildren(icon(expanded ? 'collapse' : 'expand'));
    expandBtn.title = label;
    expandBtn.setAttribute('aria-label', label);
  };
  paintExpand();
  expandBtn.addEventListener('click', () => {
    expanded = !expanded;
    dialog?.classList.toggle('is-expanded', expanded);
    paintExpand();
  });
  const sizes = el('div', 'cmp-seg cmp-sizes');
  sizes.setAttribute('role', 'group');
  sizes.setAttribute('aria-label', 'Preview width');
  const stageBody = el('div', 'cmp-stage-body');
  const picker = el('select', 'cmp-device-select');
  picker.setAttribute('aria-label', 'Device to preview');
  const placeholder = new Option('Devices', '');
  placeholder.hidden = true;
  picker.append(placeholder, ...DEVICES.map(([name, w, h], i) => new Option(`${name} (${w} × ${h})`, String(i))));
  let frame = null;
  let deviceBox = null;
  // The frame gets the device's real CSS size and is scaled down to fit, like DevTools "fit to window".
  // Only styles change, so the sandboxed frame is never moved or reloaded.
  const fitFrame = () => {
    if (!frame) return;
    const box = deviceBox.parentElement;
    if (viewport !== 'mobile' || window.matchMedia('(max-width: 500px)').matches) {
      deviceBox.removeAttribute('style');
      frame.removeAttribute('style');
      return;
    }
    if (!box.clientWidth) return; // hidden while the Code tab is open
    const [, w, h] = DEVICES[device];
    const scale = Math.min(1, (box.clientWidth - 24) / w, (box.clientHeight - 24) / h);
    deviceBox.style.width = `${w * scale}px`;
    deviceBox.style.height = `${h * scale}px`;
    Object.assign(frame.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${scale})` });
  };
  const applyViewport = () => {
    stageBody.classList.toggle('is-mobile', viewport === 'mobile');
    sizes.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.size === viewport;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    picker.value = viewport === 'mobile' ? String(device) : '';
    fitFrame();
  };
  picker.addEventListener('change', () => { device = Number(picker.value); viewport = 'mobile'; applyViewport(); });
  for (const [size, label] of [['desktop', 'Desktop'], ['mobile', 'Mobile']]) {
    const b = el('button', 'cmp-seg-btn', label);
    b.type = 'button';
    b.dataset.size = size;
    b.addEventListener('click', () => { viewport = size; applyViewport(); });
    sizes.appendChild(b);
  }
  bar.append(viewTabs, sizes, picker, expandBtn, closeButton('cmp-close cmp-close--bar'));
  if (doc) {
    frame = el('iframe', 'cmp-preview-frame');
    frame.setAttribute('sandbox', 'allow-scripts'); // deliberately NOT allow-same-origin
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.title = 'Component preview';
    frame.srcdoc = doc;
  }

  const pre = el('pre', 'cmp-source cmp-stage-code');
  const code = el('code');
  pre.tabIndex = 0;
  pre.appendChild(code);

  let viewportBox = null;
  if (frame) {
    viewportBox = el('div', 'cmp-viewport');
    deviceBox = el('div', 'cmp-device');
    deviceBox.appendChild(frame);
    viewportBox.appendChild(deviceBox);
    stageBody.appendChild(viewportBox);
    frameObserver = new ResizeObserver(fitFrame);
    frameObserver.observe(viewportBox);
  }
  const empty = el('p', 'cmp-empty', 'No source files available.');
  stageBody.append(pre, empty);

  function syncView() {
    prevBtn.setAttribute('aria-selected', String(activeView === 'preview'));
    codeBtn.setAttribute('aria-selected', String(activeView === 'code'));
    prevBtn.classList.toggle('is-active', activeView === 'preview');
    codeBtn.classList.toggle('is-active', activeView === 'code');
    const showPreview = activeView === 'preview' && Boolean(frame);
    if (viewportBox) viewportBox.hidden = !showPreview;
    pre.hidden = showPreview || !files.length;
    empty.hidden = showPreview || Boolean(files.length);
    sizes.hidden = !showPreview;
    picker.hidden = !showPreview;
  }
  prevBtn.addEventListener('click', () => { if (doc) { activeView = 'preview'; syncView(); } });
  codeBtn.addEventListener('click', () => { activeView = 'code'; syncView(); });
  stage.append(bar, stageBody);

  const live = el('span', 'visually-hidden');
  live.setAttribute('role', 'status');
  if (files.length) {
    const copy = el('button', 'cmp-btn-primary', 'Copy code');
    copy.type = 'button';
    const dl = el('button', 'cmp-btn-secondary', 'Download file');
    dl.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(files[fileIndex].source);
        live.textContent = 'Copied.';
        copy.replaceChildren('Copied ', icon('check'));
      } catch {
        live.textContent = 'Copy failed. Select the text and copy it manually.';
        copy.textContent = 'Copy failed';
      }
      setTimeout(() => { copy.textContent = 'Copy code'; }, 1600);
    });
    dl.addEventListener('click', () => {
      const f = files[fileIndex];
      const url = URL.createObjectURL(new Blob([f.source], { type: 'text/plain;charset=utf-8' }));
      const a = el('a');
      a.href = url;
      a.download = downloadName(f.path);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    actionsSlot.append(copy, dl, live);

    const fileMeta = el('p', 'cmp-meta');
    const fileTabs = el('div', 'cmp-chips');
    fileTabs.setAttribute('role', 'group');
    fileTabs.setAttribute('aria-label', 'Files');
    function paintFile() {
      const f = files[fileIndex];
      code.textContent = f.source;
      fileMeta.textContent = `${f.path} · ${languageOf(f.path)}`;
      [...fileTabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === fileIndex)));
    }
    files.forEach((f, i) => {
      const b = el('button', 'cmp-chip', f.path.split('/').pop());
      b.type = 'button';
      b.title = f.path;
      b.addEventListener('click', () => {
        fileIndex = i;
        paintFile();
        activeView = 'code';
        syncView();
      });
      fileTabs.appendChild(b);
    });
    filesSlot.append(el('span', 'cmp-label', 'Files'), fileTabs, fileMeta);
    paintFile();
  }

  const deps = Object.entries(variant.dependencies || {}).map(([k, v]) => `${k}@${v}`).join(', ');
  if (deps) {
    depsSlot.append(el('span', 'cmp-label', 'Dependencies'), el('p', 'cmp-meta', deps));
  }

  applyViewport();
  syncView();
}

search.addEventListener('input', renderGrid);

// Public MCP snippet copy controls.
(function initMcpSnippet() {
  const urlEl = document.getElementById('mcpPublicUrl');
  const preEl = document.getElementById('mcpPublicConfig');
  const copyUrlBtn = document.getElementById('mcpCopyUrlBtn');
  const copyConfigBtn = document.getElementById('mcpCopyConfigBtn');
  const statusEl = document.getElementById('mcpCopyStatus');
  if (!urlEl || !preEl) return;

  const endpoint = `${window.location.origin}/api/mcp`;
  const configJson = JSON.stringify({
    mcpServers: {
      'belal-portfolio': {
        type: 'http',
        url: endpoint,
      },
    },
  }, null, 2);

  urlEl.textContent = endpoint;
  preEl.textContent = configJson;

  async function copy(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      if (statusEl) statusEl.textContent = msg;
      setTimeout(() => { if (statusEl && statusEl.textContent === msg) statusEl.textContent = ''; }, 2000);
    } catch {
      if (statusEl) statusEl.textContent = 'Select and copy manually.';
    }
  }
  copyUrlBtn?.addEventListener('click', () => copy(endpoint, 'URL copied.'));
  copyConfigBtn?.addEventListener('click', () => copy(configJson, 'JSON config copied.'));
})();

(async function init() {
  try {
    const works = await fetchWorks({ workType: 'ui_component', limit: 100 });
    const ids = works.map((w) => w.id);
    const [byProject, covers] = await Promise.all([
      fetchComponentVariants(ids),
      fetchCoverUrls(ids).catch(() => ({})),
    ]);
    items = works.map((work) => ({ work: { ...work, cover_url: covers[work.id] || null }, variants: byProject[work.id] || [] })).filter((it) => it.variants.length);
    renderChips();
    renderGrid();
  } catch {
    status.textContent = 'Could not load components right now. Please try again later.';
  }
})();
