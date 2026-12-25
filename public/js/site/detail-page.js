// Renders a dedicated work detail page (/<category>/<slug>).
// Works both on pre-built static pages (with data-work-type / data-work-slug)
// and on the client-rendered /work-detail.html fallback route.
// All dynamic text uses textContent; URLs pass through safeUrl().

import {
  getClient,
  safeUrl,
  assetUrl,
  fetchAssetsFor,
  fetchComponentVariants,
  WORK_TYPES,
} from './portfolio-repo.js';
import { renderShell } from './shell.js';
import { parseItemPath } from './item-path.js';
import { icon } from './icons.js';
import { ROLE_LABELS } from './asset-model.js';
import { inlineShowcase } from './showcase.js';
import { t } from './i18n.js';

renderShell();

const main = document.getElementById('workDetailMain');
const back = document.getElementById('detailBack');
const status = document.getElementById('detailStatus');
const article = document.getElementById('workDetail');

const WORK_COLUMNS =
  'id, title, summary, category, project_url, github_url, android_url, android_lite_url, status, work_type, slug, sort_order, created_at';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

function setStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function setMeta(name, content, attr = 'name') {
  if (!content) return;
  let tag = document.querySelector(`meta[${attr}="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, name);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function updateHead(work, coverUrl) {
  const typeInfo = WORK_TYPES[work.work_type];
  const title = `${work.title} | ${typeInfo ? typeName(work.work_type) : 'Work'} | Belal Amr`;
  const desc = (work.summary || `${work.title} by Belal Amr Mohamed.`).slice(0, 200);
  document.title = title;
  setMeta('description', desc);
  setMeta('og:title', title, 'property');
  setMeta('og:description', desc, 'property');
  setMeta('twitter:title', title);
  setMeta('twitter:description', desc);
  const img = safeUrl(coverUrl, { allowRelative: true });
  if (img) {
    const abs = img.startsWith('http') ? img : new URL(img, window.location.origin).href;
    setMeta('og:image', abs, 'property');
  }
}

const typeName = (workType) => t(`type.${workType}`);

function renderBackLink(workType) {
  const info = WORK_TYPES[workType];
  back.replaceChildren(
    el('a', { href: info ? info.path : '/' }, icon('back'), ` ${info ? t('detail.back_to').replace('{name}', typeName(workType)) : t('detail.back_portfolio')}`)
  );
}

function renderActions(work) {
  const links = [];
  const projectHref = safeUrl(work.project_url);
  if (projectHref) {
    links.push(el('a', {
      class: 'btn btn--primary',
      href: projectHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: t(work.work_type === 'graphic_case' ? 'detail.open_case' : work.work_type === 'edited_video' ? 'detail.open_video' : 'pv.open_project'),
    }));
  }
  const ghHref = safeUrl(work.github_url);
  if (ghHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: ghHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: t('pv.source_github'),
    }));
  }
  const apkHref = safeUrl(work.android_url);
  if (apkHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: apkHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: t('pv.android_full'),
    }));
  }
  const liteHref = safeUrl(work.android_lite_url);
  if (liteHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: liteHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: t('pv.android_lite'),
    }));
  }
  return links.length ? el('div', { class: 'detail-actions' }, ...links) : null;
}

function renderGraphicGallery(assets) {
  const images = assets.filter((a) => a.media_kind === 'image');
  if (!images.length) return null;
  const list = el('ul', { class: 'asset-gallery detail-gallery' });
  for (const asset of images) {
    const url = assetUrl(asset);
    if (!url) continue;
    const fig = el('figure', {},
      el('img', { src: url, alt: asset.alt_text || '', loading: 'lazy', decoding: 'async' }),
      el('figcaption', { text: [ROLE_LABELS[asset.role], asset.caption].filter(Boolean).join(' — ') })
    );
    list.append(el('li', {}, fig));
  }
  if (!list.children.length) return null;
  return el('section', { class: 'detail-section' }, el('h2', { text: t('detail.gallery') }), list);
}

function renderVideoPlayer(assets, coverUrl) {
  const video = assets.find((a) => a.media_kind === 'video');
  const src = video ? assetUrl(video) : null;
  if (!src) return null;
  const poster = assets.find((a) => a.media_kind === 'image' && a.role === 'cover')
    || assets.find((a) => a.media_kind === 'image' && a.role === 'poster');
  const posterUrl = (poster && assetUrl(poster)) || coverUrl || undefined;
  const player = el('video', {
    class: 'edited-video detail-video',
    controls: true,
    preload: 'metadata',
    playsinline: true,
    poster: posterUrl,
    src,
  });
  player.addEventListener('loadedmetadata', () => player.classList.toggle('is-vertical', player.videoHeight > player.videoWidth));
  return el('section', { class: 'detail-section' }, el('h2', { text: t('detail.video') }), player);
}

function renderComponentSection(work, variants) {
  if (!variants?.length) return null;
  return el('section', { class: 'detail-section detail-section--component', 'aria-label': t('detail.component') }, inlineShowcase(work, variants));
}

function renderNotFound(workType) {
  renderBackLink(workType);
  setStatus('');
  article.replaceChildren(
    el('header', { class: 's-page__head' },
      el('h1', { text: t('detail.not_found') }),
      el('p', { text: t('detail.not_found_body') })
    ),
    el('div', { class: 'detail-actions' },
      el('a', { class: 'btn btn--medium', href: WORK_TYPES[workType]?.path || '/', text: WORK_TYPES[workType] ? t('detail.browse').replace('{name}', typeName(workType)) : t('detail.go_home') }))
  );
}

async function load() {
  const fromData = main?.dataset.workType && main?.dataset.workSlug
    ? { workType: main.dataset.workType, slug: main.dataset.workSlug }
    : null;
  const target = fromData || parseItemPath(window.location.pathname);

  if (!target) {
    renderNotFound(null);
    return;
  }

  renderBackLink(target.workType);
  if (!article.children.length) setStatus(t('detail.loading'));

  try {
    const client = await getClient();
    const { data, error } = await client
      .from('portfolio_projects')
      .select(WORK_COLUMNS)
      .eq('work_type', target.workType)
      .eq('slug', target.slug)
      .eq('is_published', true)
      .neq('status', 'archived')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      renderNotFound(target.workType);
      return;
    }

    const byProject = await fetchAssetsFor([data.id]).catch(() => ({}));
    const assets = byProject[data.id] || [];
    const imgAssets = assets.filter((a) => a.media_kind === 'image');
    const coverAsset = imgAssets.find((a) => a.role === 'cover')
      || imgAssets.find((a) => a.role === 'opengraph')
      || imgAssets.find((a) => a.role === 'poster')
      || imgAssets[0];
    const coverUrl = coverAsset ? assetUrl(coverAsset) : null;

    const variants = data.work_type === 'ui_component'
      ? (await fetchComponentVariants([data.id]))[data.id] || []
      : [];
    const draw = () => {
    renderBackLink(target.workType);
    updateHead(data, coverUrl);
    setStatus('');

    const header = el('header', { class: 's-page__head detail-head' },
      data.category ? el('p', { class: 'detail-eyebrow', text: data.category === 'UI Component' ? t('cmp.eyebrow') : data.category, dir: 'auto' }) : null,
      el('h1', { text: data.title, dir: 'auto' }),
      data.summary ? el('p', { class: 'detail-summary', text: data.summary, dir: 'auto' }) : null,
      renderActions(data)
    );

    const nodes = [header];
    // Components show themselves running, so a cover picture would only push that down.
    if (coverUrl && !['edited_video', 'ui_component'].includes(data.work_type)) {
      nodes.push(el('figure', { class: `detail-cover detail-cover--${data.work_type}` },
        el('img', { src: coverUrl, alt: data.title, decoding: 'async' })));
    }

    if (data.work_type === 'graphic_case') {
      const gallery = renderGraphicGallery(assets);
      if (gallery) nodes.push(gallery);
    } else if (data.work_type === 'edited_video') {
      const player = renderVideoPlayer(assets, coverUrl);
      if (player) nodes.push(player);
    } else if (data.work_type === 'ui_component') {
      const cmp = renderComponentSection(data, variants);
      if (cmp) nodes.push(cmp);
    }

    article.replaceChildren(...nodes);
    };
    draw();
    // Runs after the header's own translation pass, which resets document.title.
    window.addEventListener('belal:langchange', draw);
  } catch (error) {
    console.error('Failed to load work detail', error);
    setStatus(t('detail.unavailable'));
  }
}

load();
