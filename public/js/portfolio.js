import { createPreview, el } from './site/preview-dialog.js';
import { icon } from './site/icons.js';
import { safeUrl, WORK_TYPES, fetchAssetsFor, assetUrl, fetchComponentVariants } from './site/portfolio-repo.js';
import { ROLE_LABELS, pickCoverAsset } from './site/asset-model.js';
import { itemUrl } from './site/item-path.js';
import { orderVariants, previewDocument } from './site/component-model.js';
import { liveFrame, spinner } from './site/live-frame.js';
import { t } from './site/i18n.js';

const config = window.BELAL_PORTFOLIO_CONFIG || {};
const listRoot = document.getElementById('portfolioList');
const dialog = document.getElementById('workDialog');
window.BELAL_PORTFOLIO_PROJECTS = null;

if (listRoot && dialog) {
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
    const fallback = () => el('span', 'win__initial', (work.title || '?').trim().charAt(0).toUpperCase());
    if (src) {
      const img = el('img');
      img.src = src;
      img.alt = work.title || '';
      img.decoding = 'async';
      img.addEventListener('error', () => img.replaceWith(fallback()));
      screen.appendChild(img);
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

  // UI components run live in the dialog; the cover window is the fallback when there is no preview.
  async function renderLivePreview(work, stage) {
    const box = el('div', 'pv-live');
    box.appendChild(spinner());
    stage.replaceChildren(box);
    let doc = null;
    try {
      const variants = (await fetchComponentVariants([work.id]))[work.id] || [];
      doc = orderVariants(variants).map((v) => previewDocument(v, { thinScrollbars: true })).find(Boolean);
    } catch (e) { console.warn('Component preview unavailable', e); }
    if (!stage.isConnected) return;
    if (!doc) {
      stage.replaceChildren(windowFrame(work));
      return;
    }
    const { frame, loader } = liveFrame(doc, { className: 'pv-live__frame', title: `${work.title} preview` });
    box.replaceChildren(frame, loader);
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
    const eyebrowText = work.category || WORK_TYPES[work.work_type]?.label || t('pv.project');
    const eyebrow = el('span', 'pv-eyebrow', eyebrowText);
    eyebrow.dir = 'auto';
    info.append(eyebrow, title);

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
    if (isComponent) renderLivePreview(work, stage);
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
    info.append(el('span', 'pv-eyebrow', work.category || t('pv.youtube_video')), title);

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
    info.append(el('span', 'pv-eyebrow', work.category || 'Video'), title);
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
    info.append(el('span', 'pv-eyebrow', work.category || 'Graphic design'), title);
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

  const preview = createPreview(dialog, { render: renderWork, showNav: false });

  function createProjectCard(project, index, allProjects) {
    const item = document.createElement('li');
    item.className = 'folio-list__item column';

    const openLink = document.createElement('a');
    openLink.className = 'folio-list__item-link';
    openLink.href = safeUrl(project.project_url) || safeUrl(project.github_url) || '#workDialog';
    openLink.addEventListener('click', (event) => {
      event.preventDefault();
      preview.open(allProjects, index, openLink);
    });

    const picture = document.createElement('div');
    picture.className = 'folio-list__item-pic';
    const image = document.createElement('img');
    image.src = safeUrl(project.image_url, { allowRelative: true }) || 'images/portfolio/ns.jpg';
    image.alt = project.title || 'Portfolio project';
    image.loading = 'lazy';
    picture.appendChild(image);

    const text = document.createElement('div');
    text.className = 'folio-list__item-text';
    const category = document.createElement('div');
    category.className = 'folio-list__item-cat';
    category.dir = 'auto';
    category.textContent = project.category || 'Project';
    const title = document.createElement('div');
    title.className = 'folio-list__item-title';
    title.dir = 'auto';
    title.textContent = project.title || 'Untitled project';
    title.title = project.title || '';
    text.append(category, title);
    openLink.append(picture, text);
    item.appendChild(openLink);

    const projectUrl = safeUrl(project.project_url) || safeUrl(project.github_url);
    if (projectUrl) {
      const externalLink = document.createElement('a');
      externalLink.className = 'folio-list__proj-link';
      externalLink.href = projectUrl;
      externalLink.target = '_blank';
      externalLink.rel = 'noopener noreferrer';
      externalLink.title = `Open ${project.title || 'project'}`;
      externalLink.setAttribute('aria-label', `Open ${project.title || 'project'}`);
      externalLink.innerHTML = '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M8.14645 3.14645C8.34171 2.95118 8.65829 2.95118 8.85355 3.14645L12.8536 7.14645C13.0488 7.34171 13.0488 7.65829 12.8536 7.85355L8.85355 11.8536C8.65829 12.0488 8.34171 12.0488 8.14645 11.8536C7.95118 11.6583 7.95118 11.3417 8.14645 11.1464L11.2929 8H2.5C2.22386 8 2 7.77614 2 7.5C2 7.22386 2.22386 7 2.5 7H11.2929L8.14645 3.85355C7.95118 3.65829 7.95118 3.34171 8.14645 3.14645Z" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"/></svg>';
      item.appendChild(externalLink);
    }

    return item;
  }

  function renderProjects(projects) {
    listRoot.replaceChildren();
    listRoot.removeAttribute('aria-busy');
    projects.forEach((project, index) => {
      listRoot.appendChild(createProjectCard(project, index, projects));
    });

    if (!projects.length) {
      const empty = document.createElement('li');
      empty.className = 'portfolio-empty';
      empty.textContent = t('pv.empty_projects');
      listRoot.appendChild(empty);
    }
  }

  const SETTING_KEYS = [
    'site_title', 'site_tagline', 'about_bio',
    'contact_email', 'contact_github', 'contact_linkedin', 'contact_telegram', 'cv_url',
  ];
  const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function applySettingHooks(settings) {
    document.querySelectorAll('[data-setting]').forEach((element) => {
      const value = (settings[element.dataset.setting] || '').trim();
      if (!value) return;
      element.textContent = value;
      if (element.dataset.setting === 'about_bio') element.style.whiteSpace = 'pre-line';
    });
    document.querySelectorAll('[data-setting-href]').forEach((element) => {
      const key = element.dataset.settingHref;
      const value = (settings[key] || '').trim();
      if (!value) return;
      if (key === 'contact_email') {
        if (EMAIL_PATTERN.test(value)) element.href = `mailto:${value}`;
        return;
      }
      const safe = safeUrl(value, { allowRelative: key === 'cv_url' });
      if (safe) element.href = safe;
    });
  }

  async function loadPublicSettings(client) {
    const { data, error } = await client
      .from('portfolio_settings')
      .select('key, value')
      .in('key', SETTING_KEYS);
    if (error) throw error;

    const settings = Object.fromEntries((data || []).map(({ key, value }) => [key, value]));
    if (settings.site_title) {
      document.querySelectorAll('[data-site-title]').forEach((element) => {
        element.textContent = settings.site_title;
      });
    }
    if (settings.site_tagline) {
      const description = document.querySelector('meta[name="description"]');
      if (description) description.content = settings.site_tagline;
      document.querySelectorAll('[data-site-tagline]').forEach((element) => {
        element.textContent = settings.site_tagline;
      });
    }
    applySettingHooks(settings);
  }

  async function loadFeaturedVideos(client) {
    try {
      const { data, error } = await client.from('youtube_videos')
        .select('youtube_video_id, title, thumbnail_url, sort_order')
        .eq('featured', true).eq('is_visible', true).eq('privacy_status', 'public')
        .order('sort_order', { ascending: true }).limit(12);
      if (error) throw error;
      return (data || []).filter((v) => VIDEO_ID.test(v.youtube_video_id || '')).map((v) => ({
        title: v.title,
        category: 'YouTube video',
        summary: '',
        work_type: 'youtube_video',
        youtube_video_id: v.youtube_video_id,
        image_url: /^https:\/\//.test(v.thumbnail_url || '') ? v.thumbnail_url : null,
        project_url: `https://www.youtube.com/watch?v=${v.youtube_video_id}`,
        github_url: null,
      }));
    } catch (e) { console.warn('Featured videos unavailable', e); return []; }
  }

  async function loadCoverUrls(client, projectIds) {
    if (!projectIds.length) return {};
    try {
      const { data, error } = await client
        .from('portfolio_assets')
        .select('portfolio_project_id, role, bucket, storage_path, external_url, sort_order')
        .in('portfolio_project_id', projectIds)
        .eq('media_kind', 'image')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      const byProject = {};
      for (const a of data || []) (byProject[a.portfolio_project_id] ||= []).push(a);
      const out = {};
      for (const [id, list] of Object.entries(byProject)) {
        const hit = list.find((a) => a.role === 'cover')
          || list.find((a) => a.role === 'opengraph')
          || list.find((a) => a.role === 'poster')
          || list[0];
        if (!hit) continue;
        if (hit.external_url) out[id] = hit.external_url;
        else if (hit.storage_path && hit.bucket && config.supabaseUrl) {
          const encoded = hit.storage_path.split('/').map(encodeURIComponent).join('/');
          out[id] = `${config.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(hit.bucket)}/${encoded}`;
        }
      }
      return out;
    } catch (e) { console.warn('Cover assets unavailable', e); return {}; }
  }

  async function loadPortfolio() {
    if (!window.supabase || !config.supabaseUrl || !config.publishableKey) {
      console.error('Portfolio Supabase configuration is missing.');
      renderProjects([]);
      return;
    }

    const client = window.supabase.createClient(config.supabaseUrl, config.publishableKey);
    try {
      const [{ data, error }, videos] = await Promise.all([
        client
          .from('portfolio_projects')
          .select('id, title, summary, category, project_url, github_url, android_url, android_lite_url, status, work_type, slug, is_published')
          .eq('is_published', true)
          .neq('status', 'archived')
          .eq('status', 'featured')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
        loadFeaturedVideos(client),
      ]);
      loadPublicSettings(client).catch((settingsError) => {
        console.warn('Public settings failed to load', settingsError);
      });
      if (error) throw error;
      const projects = data || [];
      const covers = await loadCoverUrls(client, projects.map((p) => p.id));
      const withCovers = projects.map((p) => ({ ...p, image_url: covers[p.id] || null }));
      window.BELAL_PORTFOLIO_PROJECTS = [...withCovers, ...(videos || [])];
      renderProjects(window.BELAL_PORTFOLIO_PROJECTS);
    } catch (error) {
      console.error('Public portfolio data failed to load', error);
      window.BELAL_PORTFOLIO_PROJECTS = null;
      renderProjects([]);
      const notice = document.createElement('p');
      notice.className = 'portfolio-empty';
      notice.textContent = 'Portfolio projects are temporarily unavailable.';
      listRoot.replaceChildren(notice);
    }
  }

  window.BELAL_PORTFOLIO_PROJECTS_READY = loadPortfolio();
}
