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
import {
  FORMATS,
  orderVariants,
  orderFiles,
  sourceFiles,
  languageOf,
  downloadName,
  previewDocument,
} from './component-model.js';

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
  const title = `${work.title} | ${typeInfo ? typeInfo.label : 'Work'} | Belal Amr`;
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

function renderBackLink(workType) {
  const info = WORK_TYPES[workType];
  back.replaceChildren(
    el('a', { href: info ? info.path : '/' }, icon('back'), info ? ` Back to ${info.label}` : ' Back to portfolio')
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
      text: work.work_type === 'graphic_case' ? 'Open case' : work.work_type === 'edited_video' ? 'Open video link' : 'Open project',
    }));
  }
  const ghHref = safeUrl(work.github_url);
  if (ghHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: ghHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: 'Source on GitHub',
    }));
  }
  const apkHref = safeUrl(work.android_url);
  if (apkHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: apkHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: 'Android App (Full APK)',
    }));
  }
  const liteHref = safeUrl(work.android_lite_url);
  if (liteHref) {
    links.push(el('a', {
      class: 'btn btn--medium',
      href: liteHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: 'Android App (Lite APK)',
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
  return el('section', { class: 'detail-section' }, el('h2', { text: 'Gallery' }), list);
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
  return el('section', { class: 'detail-section' }, el('h2', { text: 'Video' }), player);
}

function renderComponentSection(variants) {
  const ordered = orderVariants(variants || []);
  if (!ordered.length) return null;
  const section = el('section', { class: 'detail-section' }, el('h2', { text: 'Component' }));
  const tabs = el('div', { class: 'cmp-chips', role: 'tablist', 'aria-label': 'Component formats' });
  const panel = el('div', { class: 'detail-cmp-panel' });

  function showVariant(variant) {
    panel.replaceChildren();
    const doc = previewDocument(variant);
    if (doc) {
      const iframe = el('iframe', {
        class: 'cmp-preview',
        title: `${FORMATS[variant.format]?.label || variant.format} preview`,
        sandbox: 'allow-scripts',
        referrerpolicy: 'no-referrer',
      });
      iframe.srcdoc = doc;
      panel.append(el('h3', { class: 'cmp-h', text: 'Preview' }), iframe);
    }

    const files = orderFiles(sourceFiles(variant.files || []));
    if (!files.length) return;
    panel.append(el('h3', { class: 'cmp-h', text: 'Source files' }));
    const fileTabs = el('div', { class: 'cmp-chips' });
    const code = el('code');
    const pre = el('pre', { class: 'cmp-source' }, code);
    const filebar = el('div', { class: 'cmp-filebar' });
    const copyBtn = el('button', { type: 'button', class: 'btn btn--small', text: 'Copy file' });
    const dlBtn = el('button', { type: 'button', class: 'btn btn--small', text: 'Download' });
    let activeFile = files[0];

    function showFile(file) {
      activeFile = file;
      code.textContent = file.source || '';
      [...fileTabs.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.path === file.path)));
    }

    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(activeFile.source || '');
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy file'; }, 1500);
      } catch {
        copyBtn.textContent = 'Copy failed';
      }
    });
    dlBtn.addEventListener('click', () => {
      const blob = new Blob([activeFile.source || ''], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: downloadName(activeFile.path) });
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    for (const file of files) {
      const btn = el('button', {
        type: 'button',
        class: 'cmp-chip',
        'data-path': file.path,
        'aria-pressed': String(file === activeFile),
        text: `${file.path} (${languageOf(file.path)})`,
      });
      btn.addEventListener('click', () => showFile(file));
      fileTabs.append(btn);
    }
    filebar.append(copyBtn, dlBtn);
    showFile(activeFile);
    panel.append(fileTabs, filebar, pre);
  }

  ordered.forEach((variant, idx) => {
    const btn = el('button', {
      type: 'button',
      class: 'cmp-chip',
      role: 'tab',
      'aria-pressed': String(idx === 0),
      'aria-selected': String(idx === 0),
      text: FORMATS[variant.format]?.label || variant.format,
    });
    btn.addEventListener('click', () => {
      [...tabs.children].forEach((b) => {
        const active = b === btn;
        b.setAttribute('aria-pressed', String(active));
        b.setAttribute('aria-selected', String(active));
      });
      showVariant(variant);
    });
    tabs.append(btn);
  });

  showVariant(ordered[0]);
  section.append(tabs, panel);
  return section;
}

function renderNotFound(workType) {
  renderBackLink(workType);
  setStatus('');
  article.replaceChildren(
    el('header', { class: 's-page__head' },
      el('h1', { text: 'Work item not found' }),
      el('p', { text: 'This page may have been unpublished, renamed, or moved.' })
    ),
    el('div', { class: 'detail-actions' },
      el('a', { class: 'btn btn--medium', href: WORK_TYPES[workType]?.path || '/', text: WORK_TYPES[workType] ? `Browse ${WORK_TYPES[workType].label}` : 'Go home' }))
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
  if (!article.children.length) setStatus('Loading…');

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

    updateHead(data, coverUrl);
    setStatus('');

    const header = el('header', { class: 's-page__head detail-head' },
      data.category ? el('p', { class: 'detail-eyebrow', text: data.category }) : null,
      el('h1', { text: data.title }),
      data.summary ? el('p', { class: 'detail-summary', text: data.summary }) : null,
      renderActions(data)
    );

    const nodes = [header];
    if (coverUrl && data.work_type !== 'edited_video') {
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
      const cmpByProject = await fetchComponentVariants([data.id]);
      const cmp = renderComponentSection(cmpByProject[data.id] || []);
      if (cmp) nodes.push(cmp);
    }

    article.replaceChildren(...nodes);
  } catch (error) {
    console.error('Failed to load work detail', error);
    setStatus('This work item is temporarily unavailable. Please try again later.');
  }
}

load();
