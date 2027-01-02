// Graphic Designs: one card per client/project; the dialog is a gallery viewer
// with thumbnails, arrow keys/swipe and a background switch (useful for logos).
import { fetchWorks, fetchAssetsFor, assetUrl } from './portfolio-repo.js';
import { renderShell } from './shell.js';
import { ROLE_LABELS, pickCoverAsset, pickCoverVideoAsset } from './asset-model.js';
import { createCoverMedia } from './cover-media.js';
import { icon } from './icons.js';
import { createPreview, el } from './preview-dialog.js';
import { t } from './i18n.js';
import { typeLabel, workFacts } from './work-facts.js';

renderShell();

const grid = document.getElementById('workGrid');
const status = document.getElementById('workStatus');
let background = 'dark';

function setStatus(message) { status.textContent = message; status.hidden = !message; }

const imageAssets = (assets) => (assets || []).filter((a) => a.media_kind === 'image' && assetUrl(a));
const assetName = (title, asset) => asset.alt_text || `${title}: ${ROLE_LABELS[asset.role] || 'image'}`;

function render({ work, images }, body) {
  const view = el('div', 'gv');
  const stage = el('div', 'gv-stage');
  stage.setAttribute('data-swipe', '');
  stage.dataset.bg = background;

  const info = el('div', 'gv-info');
  const title = el('h2', 'pv-title', work.title);
  title.id = 'workDialogTitle';
  title.dir = 'auto';
  info.append(el('span', 'pv-eyebrow', t('pv.graphic_design')), title);
  const facts = workFacts(work);
  if (facts) info.appendChild(facts);
  if (work.summary) {
    const summary = el('p', 'pv-summary', work.summary);
    summary.dir = 'auto';
    info.appendChild(summary);
  }
  view.append(stage, info);
  body.appendChild(view);

  if (!images.length) {
    stage.appendChild(el('p', 'gv-empty', t('pv.no_images')));
    return null;
  }

  let current = 0;
  const img = el('img', 'gv-image');
  img.decoding = 'async';
  const caption = el('p', 'gv-caption');
  caption.setAttribute('role', 'status');
  const thumbs = el('div', 'gv-thumbs');

  function paint(to) {
    current = (to + images.length) % images.length;
    const asset = images[current];
    img.src = assetUrl(asset);
    img.alt = assetName(work.title, asset);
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
    b.setAttribute('aria-pressed', String(background === value));
    b.addEventListener('click', () => {
      background = value;
      stage.dataset.bg = value;
      [...swatches.children].forEach((s) => s.setAttribute('aria-pressed', String(s === b)));
    });
    swatches.appendChild(b);
  }
  stage.append(img, swatches);
  info.append(caption);

  if (images.length > 1) {
    images.forEach((asset, i) => {
      const b = el('button', 'gv-thumb');
      b.type = 'button';
      b.setAttribute('aria-label', `Show ${assetName(work.title, asset)}`);
      const t = el('img');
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
  // With one image, arrows and swipe move to the next project instead.
  return images.length > 1 ? { step: (d) => paint(current + d) } : null;
}

const preview = createPreview(document.getElementById('workDialog'), { render });

function card(item, index, list) {
  const { work, images, coverVideoUrl } = item;
  const li = el('li', 'work-card');
  const open = el('button', `work-card__open${images.length > 1 ? ' is-stack' : ''}`);
  open.type = 'button';
  open.addEventListener('click', () => preview.open(list, index, open));

  const pic = el('span', 'work-card__pic');
  const cover = pickCoverAsset(images);
  const coverUrl = cover ? assetUrl(cover) : null;
  if (coverUrl || coverVideoUrl) {
    const media = createCoverMedia({
      imageUrl: coverUrl,
      videoUrl: coverVideoUrl || null,
      lazy: true,
      onError: () => media.remove(),
    });
    if (media.tagName === 'IMG') {
      // The card takes the cover's own shape (clamped so a very tall or wide image cannot break a row).
      media.addEventListener('load', () => {
        if (media.naturalHeight) li.style.setProperty('--ar', Math.min(2.4, Math.max(0.5, media.naturalWidth / media.naturalHeight)).toFixed(3));
      });
    }
    pic.appendChild(media);
  }
  const count = images.length;
  const text = el('span', 'work-card__text');
  text.append(
    el('span', 'work-card__cat', [work.category, count ? `${count} ${count === 1 ? 'piece' : 'pieces'}` : ''].filter(Boolean).join(' · ')),
    el('span', 'work-card__title', work.title),
  );
  open.append(pic, text);
  li.appendChild(open);
  return li;
}

async function load() {
  setStatus(t('common.loading'));
  try {
    const works = await fetchWorks({ workType: 'graphic_case' });
    // Assets are decoration: a failure still lists the cases.
    const assets = await fetchAssetsFor(works.map((w) => w.id)).catch((e) => { console.warn(e); return {}; });
    const list = works.map((work) => {
      const workAssets = assets[work.id] || [];
      const videoCover = pickCoverVideoAsset(workAssets);
      return {
        work,
        images: imageAssets(workAssets),
        coverVideoUrl: videoCover ? assetUrl(videoCover) : null,
      };
    });
    grid.replaceChildren(...list.map(card));
    setStatus(works.length ? '' : t('page.graphics.empty'));
  } catch (error) {
    console.error('Failed to load graphic designs', error);
    setStatus(t('common.unavailable'));
  }
}
load();
