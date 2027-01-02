// One work item's showcase body (website, app, graphic gallery, video, component summary).
// Shared by the home page dialog and the dashboard preview.
import { el } from './preview-dialog.js';
import { icon } from './icons.js';
import { safeUrl, fetchAssetsFor, assetUrl } from './portfolio-repo.js';
import { ROLE_LABELS, pickCoverAsset } from './asset-model.js';
import { itemUrl } from './item-path.js';
import { createCoverMedia } from './cover-media.js';
import { t } from './i18n.js';
import { typeLabel, workFacts } from './work-facts.js';

export function createWorkRenderer() {
  let galleryBackground = 'dark';
  const assetsCache = new Map();
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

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

  function windowFrame(work) {
    const frame = el('span', 'win');
    const chrome = el('span', 'win__bar');
    chrome.append(el('i'), el('i'), el('i'), el('span', 'win__url', host(work.project_url) || work.title));
    const screen = el('span', 'win__screen');
    const src = safeUrl(work.image_url, { allowRelative: true });
    const videoSrc = safeUrl(work.cover_video_url, { allowRelative: false });
    const fallback = () => el('span', 'win__initial', (work.title || '?').trim().charAt(0).toUpperCase());
    if (src || videoSrc) {
      const media = createCoverMedia({
        imageUrl: src || null,
        videoUrl: videoSrc || null,
        alt: work.title || '',
        lazy: false,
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

  async function loadProjectAssets(id) {
    if (!id) return [];
    if (assetsCache.has(id)) return assetsCache.get(id);
    const byProject = await fetchAssetsFor([id]).catch(() => ({}));
    const list = byProject[id] || [];
    assetsCache.set(id, list);
    return list;
  }

  function renderSplitLayout(work, body, { isApp = false, isComponent = false } = {}) {
    const layout = el('div', `pv-split${isApp ? ' pv-split--app' : ''}`);
    const stage = el('div', 'pv-stage');
    stage.setAttribute('data-swipe', '');
    stage.appendChild(windowFrame(work));

    const info = el('div', 'pv-info');
    const title = el('h2', 'pv-title', work.title || 'Project');
    title.id = 'workDialogTitle';
    title.dir = 'auto';
    const eyebrowText = typeLabel(work) || t('pv.project');
    const eyebrow = el('span', 'pv-eyebrow', eyebrowText);
    eyebrow.dir = 'auto';
    info.append(eyebrow, title);
    const facts = workFacts(work);
    if (facts) info.appendChild(facts);

    if (isApp && platforms(work).length) info.appendChild(badges(work));
    if (work.summary) {
      const summary = el('p', 'pv-summary', work.summary);
      summary.dir = 'auto';
      info.appendChild(summary);
    }

    const actions = el('div', 'pv-actions');
    const detailPath = itemUrl(work);
    const project = safeUrl(work.project_url);
    if (isComponent && detailPath) {
      const open = el('a', 'pv-btn pv-btn--primary', t('pv.open_component'));
      open.href = detailPath;
      open.appendChild(icon('external'));
      actions.appendChild(open);
    } else if (project) {
      const open = action(project, t('pv.open_project'), 'primary');
      open.appendChild(icon('external'));
      actions.appendChild(open);
    }
    const source = safeUrl(work.github_url);
    if (source) actions.appendChild(action(source, t('pv.source_github')));
    if (actions.childElementCount) info.appendChild(actions);

    const apks = [[work.android_url, t('pv.android_full')], [work.android_lite_url, t('pv.android_lite')]]
      .map(([url, label]) => [safeUrl(url), label])
      .filter(([href]) => href);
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

  function renderYoutube(work, body) {
    const layout = el('div', 'pv-split');
    const stage = el('div', 'pv-stage');
    if (VIDEO_ID.test(work.youtube_video_id || '')) {
      const wrap = el('div', 'pv-media-frame');
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${work.youtube_video_id}?rel=0`;
      frame.title = work.title || 'YouTube video';
      frame.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.className = 'yt-frame';
      wrap.appendChild(frame);
      stage.appendChild(wrap);
    } else {
      stage.appendChild(windowFrame(work));
    }

    const info = el('div', 'pv-info');
    const title = el('h2', 'pv-title', work.title || 'Video');
    title.id = 'workDialogTitle';
    title.dir = 'auto';
    info.append(el('span', 'pv-eyebrow', t('pv.youtube_video')), title);

    const actions = el('div', 'pv-actions');
    const ytHref = safeUrl(work.project_url);
    if (ytHref) {
      const open = action(ytHref, t('pv.watch_youtube'), 'primary');
      open.appendChild(icon('external'));
      actions.appendChild(open);
    }
    if (actions.childElementCount) info.appendChild(actions);

    layout.append(stage, info);
    body.appendChild(layout);
  }

  function renderEditedVideo(work, body) {
    const layout = el('div', 'pv-split');
    const stage = el('div', 'pv-stage');
    const info = el('div', 'pv-info');
    const title = el('h2', 'pv-title', work.title || 'Video');
    title.id = 'workDialogTitle';
    title.dir = 'auto';
    info.append(el('span', 'pv-eyebrow', typeLabel(work) || 'Video'), title);
    const facts = workFacts(work);
    if (facts) info.appendChild(facts);
    if (work.summary) {
      const summary = el('p', 'pv-summary', work.summary);
      summary.dir = 'auto';
      info.appendChild(summary);
    }

    const wrap = el('div', 'pv-media-frame');
    if (work.image_url) {
      const img = document.createElement('img');
      img.src = safeUrl(work.image_url, { allowRelative: true }) || '';
      img.alt = work.title || '';
      wrap.appendChild(img);
    }
    stage.appendChild(wrap);
    layout.append(stage, info);
    body.appendChild(layout);

    loadProjectAssets(work.id).then((assets) => {
      if (!stage.isConnected) return;
      const video = assets.find((a) => a.media_kind === 'video' && a.role === 'edited_video');
      const src = video && assetUrl(video);
      if (!src) return;
      const poster = assets.find((a) => a.media_kind === 'image' && a.role === 'cover')
        || assets.find((a) => a.media_kind === 'image' && a.role === 'poster');
      const player = document.createElement('video');
      player.className = 'edited-video';
      player.controls = true;
      player.preload = 'metadata';
      player.playsInline = true;
      player.setAttribute('aria-label', work.title || 'Video');
      const posterUrl = poster && assetUrl(poster);
      if (posterUrl) player.poster = posterUrl;
      player.src = src;
      wrap.replaceChildren(player);
    });
  }

  function renderGraphicGallery(work, body) {
    const view = el('div', 'gv');
    const stage = el('div', 'gv-stage');
    stage.setAttribute('data-swipe', '');
    stage.dataset.bg = galleryBackground;

    const info = el('div', 'gv-info');
    const title = el('h2', 'pv-title', work.title || 'Graphic design');
    title.id = 'workDialogTitle';
    title.dir = 'auto';
    info.append(el('span', 'pv-eyebrow', typeLabel(work) || 'Graphic design'), title);
    const facts = workFacts(work);
    if (facts) info.appendChild(facts);
    if (work.summary) {
      const summary = el('p', 'pv-summary', work.summary);
      summary.dir = 'auto';
      info.appendChild(summary);
    }
    view.append(stage, info);
    body.appendChild(view);

    let current = 0;
    let images = [];
    const img = el('img', 'gv-image');
    img.decoding = 'async';
    const caption = el('p', 'gv-caption');
    caption.setAttribute('role', 'status');
    const thumbs = el('div', 'gv-thumbs');

    const assetName = (asset) => asset.alt_text || `${work.title}: ${ROLE_LABELS[asset.role] || 'image'}`;

    function paint(to) {
      if (!images.length) return;
      current = (to + images.length) % images.length;
      const asset = images[current];
      img.src = assetUrl(asset);
      img.alt = assetName(asset);
      const label = [ROLE_LABELS[asset.role], asset.caption].filter(Boolean).join(': ');
      caption.textContent = images.length > 1 ? `${current + 1} of ${images.length} · ${label}` : label;
      [...thumbs.children].forEach((b, i) => b.setAttribute('aria-current', String(i === current)));
      const active = thumbs.children[current];
      if (active) thumbs.scrollLeft = active.offsetLeft - (thumbs.clientWidth - active.clientWidth) / 2;
    }

    const swatches = el('div', 'gv-bg');
    swatches.setAttribute('role', 'group');
    swatches.setAttribute('aria-label', 'Preview background');
    for (const [value, label] of [['dark', 'Dark'], ['light', 'Light'], ['grid', 'Transparency grid']]) {
      const b = el('button', `gv-swatch gv-swatch--${value}`);
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', `${label} background`);
      b.setAttribute('aria-pressed', String(galleryBackground === value));
      b.addEventListener('click', () => {
        galleryBackground = value;
        stage.dataset.bg = value;
        [...swatches.children].forEach((s) => s.setAttribute('aria-pressed', String(s === b)));
      });
      swatches.appendChild(b);
    }
    stage.append(img, swatches);

    const coverFallback = safeUrl(work.image_url, { allowRelative: true });
    if (coverFallback) {
      img.src = coverFallback;
      img.alt = work.title || '';
    }

    const controller = {
      step(direction) {
        if (images.length > 1) paint(current + direction);
        else return false;
      },
    };

    loadProjectAssets(work.id).then((assets) => {
      if (!stage.isConnected) return;
      images = assets.filter((a) => a.media_kind === 'image' && assetUrl(a));
      if (!images.length) return;
      const cover = pickCoverAsset(images);
      if (cover) {
        const idx = images.indexOf(cover);
        if (idx > 0) images = [cover, ...images.filter((_, i) => i !== idx)];
      }
      info.appendChild(caption);
      if (images.length > 1) {
        images.forEach((asset, i) => {
          const b = el('button', 'gv-thumb');
          b.type = 'button';
          b.setAttribute('aria-label', `Show ${assetName(asset)}`);
          const t = document.createElement('img');
          t.src = assetUrl(asset);
          t.alt = '';
          t.loading = 'lazy';
          b.appendChild(t);
          b.addEventListener('click', () => paint(i));
          thumbs.appendChild(b);
        });
        info.appendChild(thumbs);
      }
      const full = el('a', 'pv-btn', t('pv.open_image'));
      full.appendChild(icon('external'));
      full.target = '_blank';
      full.rel = 'noopener noreferrer';
      full.addEventListener('click', () => { full.href = assetUrl(images[current]); });
      full.href = assetUrl(images[0]);
      info.appendChild(full);
      paint(0);
    });

    return controller;
  }

  function renderWork(work, body) {
    if (work.work_type === 'youtube_video') {
      renderYoutube(work, body);
      return null;
    }
    if (work.work_type === 'edited_video') {
      renderEditedVideo(work, body);
      return null;
    }
    if (work.work_type === 'graphic_case') {
      return renderGraphicGallery(work, body);
    }
    renderSplitLayout(work, body, {
      isApp: work.work_type === 'app_tool',
      isComponent: work.work_type === 'ui_component',
    });
    return null;
  }

  return renderWork;
}
