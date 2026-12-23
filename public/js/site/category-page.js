// Renders a work-type category page (Websites, Apps & Tools).
// Titles/summaries are written with textContent only (never innerHTML).
import { fetchWorks, fetchCoverUrls, safeUrl, WORK_TYPES } from './portfolio-repo.js';
import { renderShell } from './shell.js';
import { itemUrl } from './item-path.js';
import { createPreview, el } from './preview-dialog.js';

renderShell();

const grid = document.getElementById('workGrid');
const status = document.getElementById('workStatus');
const workType = grid && grid.dataset.workType;
const isApps = workType === 'app_tool';

function setStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function host(url) {
  const href = safeUrl(url);
  return href ? new URL(href).hostname.replace(/^www\./, '') : '';
}

function platforms(work) {
  return [
    safeUrl(work.project_url) && 'Web',
    (safeUrl(work.android_url) || safeUrl(work.android_lite_url)) && 'Android',
    safeUrl(work.github_url) && 'Source',
  ].filter(Boolean);
}

function badges(work) {
  const row = el('span', 'pv-badges');
  row.append(...platforms(work).map((name) => el('span', 'pv-badge', name)));
  return row;
}

// A screenshot in a window frame; the address bar shows the real host name.
function windowFrame(work, { alt = '', lazy = false } = {}) {
  const frame = el('span', 'win');
  const chrome = el('span', 'win__bar');
  chrome.append(el('i'), el('i'), el('i'), el('span', 'win__url', host(work.project_url) || work.title));
  const screen = el('span', 'win__screen');
  const src = safeUrl(work.cover_url, { allowRelative: true });
  const fallback = () => el('span', 'win__initial', (work.title || '?').trim().charAt(0).toUpperCase());
  if (src) {
    const img = el('img');
    img.src = src;
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => img.replaceWith(fallback()));
    screen.appendChild(img);
  } else {
    screen.appendChild(fallback());
  }
  frame.append(chrome, screen);
  return frame;
}

function action(href, label, kind, external = true) {
  const a = el('a', `pv-btn${kind ? ` pv-btn--${kind}` : ''}`, label);
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function render(work, body) {
  const layout = el('div', `pv-split${isApps ? ' pv-split--app' : ''}`);
  const stage = el('div', 'pv-stage');
  stage.setAttribute('data-swipe', '');
  stage.appendChild(windowFrame(work, { alt: work.title }));

  const info = el('div', 'pv-info');
  const title = el('h2', 'pv-title', work.title);
  title.id = 'workDialogTitle';
  info.append(el('span', 'pv-eyebrow', work.category || WORK_TYPES[workType].label), title);
  if (isApps && platforms(work).length) info.appendChild(badges(work));
  if (work.summary) info.appendChild(el('p', 'pv-summary', work.summary));

  const actions = el('div', 'pv-actions');
  const project = safeUrl(work.project_url);
  const detail = itemUrl(work);
  if (project) actions.appendChild(action(project, 'Open project ↗', 'primary'));
  if (detail) actions.appendChild(action(detail, 'View full page', project ? '' : 'primary', false));
  const source = safeUrl(work.github_url);
  if (source) actions.appendChild(action(source, 'Source on GitHub'));
  info.appendChild(actions);

  const apks = [[work.android_url, 'Android (Full APK)'], [work.android_lite_url, 'Android (Lite APK)']]
    .map(([url, label]) => [safeUrl(url), label]).filter(([href]) => href);
  if (apks.length) {
    const group = el('div', 'pv-android');
    group.appendChild(el('span', 'pv-eyebrow', 'Get it on Android'));
    group.append(...apks.map(([href, label]) => action(href, `↓ ${label}`)));
    info.appendChild(group);
  }

  layout.append(stage, info);
  body.appendChild(layout);
}

const preview = createPreview(document.getElementById('workDialog'), { render });

function card(work, index, works) {
  const li = el('li', 'work-card');
  const open = el('button', 'work-card__open');
  open.type = 'button';
  open.addEventListener('click', () => preview.open(works, index, open));

  const text = el('span', 'work-card__text');
  text.append(el('span', 'work-card__cat', work.category || ''), el('span', 'work-card__title', work.title));
  if (isApps) {
    if (work.summary) text.appendChild(el('span', 'work-card__desc', work.summary));
    text.appendChild(badges(work));
  }
  open.append(windowFrame(work, { lazy: true }), text);
  li.appendChild(open);
  return li;
}

async function load() {
  setStatus('Loading…');
  try {
    const works = await fetchWorks({ workType });
    const covers = await fetchCoverUrls(works.map((w) => w.id)).catch(() => ({}));
    const withCovers = works.map((w) => ({ ...w, cover_url: covers[w.id] || null }));
    grid.replaceChildren(...withCovers.map(card));
    setStatus(withCovers.length ? '' : `${WORK_TYPES[workType].label} will appear here soon.`);
  } catch (error) {
    console.error('Failed to load works', error);
    setStatus('This section is temporarily unavailable. Please try again later.');
  }
}

load();
