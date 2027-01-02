// Renders a work-type category page (Websites, Apps & Tools).
// Titles/summaries are written with textContent only (never innerHTML).
import { fetchWorks, fetchCoverMedia, safeUrl } from './portfolio-repo.js';
import { createCoverMedia } from './cover-media.js';
import { renderShell } from './shell.js';
import { icon } from './icons.js';
import { createPreview, el } from './preview-dialog.js';
import { t } from './i18n.js';
import { typeLabel, workFacts } from './work-facts.js';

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
  const videoSrc = safeUrl(work.cover_video_url, { allowRelative: false });
  const fallback = () => el('span', 'win__initial', (work.title || '?').trim().charAt(0).toUpperCase());
  if (src || videoSrc) {
    const media = createCoverMedia({
      imageUrl: src || null,
      videoUrl: videoSrc || null,
      alt,
      lazy,
      onError: () => media.replaceWith(fallback()),
    });
    screen.appendChild(media);
  } else {
    screen.appendChild(fallback());
  }
  frame.append(chrome, screen);
  return frame;
}

function action(href, label, kind) {
  const a = el('a', `pv-btn${kind ? ` pv-btn--${kind}` : ''}`, label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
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
  title.dir = 'auto';
  info.append(el('span', 'pv-eyebrow', typeLabel({ work_type: workType })), title);
  const facts = workFacts(work);
  if (facts) info.appendChild(facts);
  if (isApps && platforms(work).length) info.appendChild(badges(work));
  if (work.summary) {
    const summary = el('p', 'pv-summary', work.summary);
    summary.dir = 'auto';
    info.appendChild(summary);
  }

  const actions = el('div', 'pv-actions');
  const project = safeUrl(work.project_url);
  if (project) {
    const open = action(project, t('pv.open_project'), 'primary');
    open.appendChild(icon('external'));
    actions.appendChild(open);
  }
  const source = safeUrl(work.github_url);
  if (source) actions.appendChild(action(source, t('pv.source_github')));
  info.appendChild(actions);

  const apks = [[work.android_url, t('pv.android_full')], [work.android_lite_url, t('pv.android_lite')]]
    .map(([url, label]) => [safeUrl(url), label]).filter(([href]) => href);
  if (apks.length) {
    const group = el('div', 'pv-android');
    group.appendChild(el('span', 'pv-eyebrow', t('pv.get_android')));
    group.append(...apks.map(([href, label]) => {
      const link = action(href, ` ${label}`);
      link.prepend(icon('download'));
      return link;
    }));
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
  setStatus(t('common.loading'));
  try {
    const works = await fetchWorks({ workType });
    const covers = await fetchCoverMedia(works.map((w) => w.id)).catch(() => ({}));
    const withCovers = works.map((w) => ({
      ...w,
      cover_url: covers[w.id]?.imageUrl || null,
      cover_video_url: covers[w.id]?.videoUrl || null,
    }));
    grid.replaceChildren(...withCovers.map(card));
    const emptyKey = isApps ? 'page.apps.empty' : 'page.websites.empty';
    setStatus(withCovers.length ? '' : t(emptyKey));
  } catch (error) {
    console.error('Failed to load works', error);
    setStatus(t('common.unavailable'));
  }
}

load();
