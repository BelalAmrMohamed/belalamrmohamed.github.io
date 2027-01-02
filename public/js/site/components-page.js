// /ui-components: searchable catalog; 21st.dev-inspired dark showcase dialog with
// Preview/Code tabs, expand toggle, sandboxed iframe (sandbox="allow-scripts", no
// allow-same-origin), and source viewer (textContent only).
import { fetchWorks, fetchCoverMedia, fetchComponentVariants, safeUrl } from './portfolio-repo.js';
import { createCoverMedia } from './cover-media.js';
import { renderShell } from './shell.js';
import { FORMATS, orderVariants, previewDocument } from './component-model.js';
import { liveFrame, spinner } from './live-frame.js';
import { openShowcase } from './showcase.js';
import { t } from './i18n.js';

renderShell();

const status = document.getElementById('workStatus');
const grid = document.getElementById('cmpGrid');
const search = document.getElementById('cmpSearch');
const chipsBox = document.getElementById('cmpFormats');
let items = [];
let formatFilter = '';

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
    const { frame, loader } = liveFrame(target.previewDoc);
    frame.tabIndex = -1;
    frame.style.transform = `scale(${target.clientWidth / 800})`;
    target.replaceChildren(frame, loader); // the frame stays first: thumbSize scales it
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
  box.appendChild(spinner()); // visible while waiting to be scrolled near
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
  const video = safeUrl(it.work.cover_video_url, { allowRelative: false });
  if (img || video) {
    const media = createCoverMedia({
      imageUrl: img || null,
      videoUrl: video || null,
      lazy: true,
      playMode: 'hover',
      onError: () => { media.remove(); livePreview(it, pic); },
    });
    pic.appendChild(media);
  } else {
    livePreview(it, pic);
  }
  const text = el('div', 'work-card__text');
  text.append(
    el('span', 'work-card__cat', it.variants.map((v) => FORMATS[v.format]?.label || v.format).join(' · ')),
    el('span', 'work-card__title', it.work.title)
  );
  open.append(pic, text);
  open.addEventListener('click', () => openShowcase(it.work, it.variants));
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
      fetchCoverMedia(ids).catch(() => ({})),
    ]);
    items = works.map((work) => ({
      work: {
        ...work,
        cover_url: covers[work.id]?.imageUrl || null,
        cover_video_url: covers[work.id]?.videoUrl || null,
      },
      variants: byProject[work.id] || [],
    })).filter((it) => it.variants.length);
    renderChips();
    renderGrid();
  } catch {
    status.textContent = 'Could not load components right now. Please try again later.';
  }
})();
