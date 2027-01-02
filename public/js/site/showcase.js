// The component showcase: Preview/Code tabs, device sizes, copy / prompt / download, files and dependencies.
// Used as a dialog on /ui-components and the home page, and inline on /ui-components/<slug>.
import { icon } from './icons.js';
import { FORMATS, languageOf, orderFiles, orderVariants, downloadName, previewDocument, sourceFiles } from './component-model.js';
import { itemUrl } from './item-path.js';
import { liveFrame, spinner } from './live-frame.js';
import { bundleText, zipFiles, buildAiPrompt } from './component-export.js';
import { t } from './i18n.js';
import { workFacts } from './work-facts.js';

let viewport = 'desktop'; // preview frame width; kept while browsing components
// Default device list of Chrome DevTools' device toolbar (CSS px, portrait unless the device is landscape).
const DEVICES = [
  ['iPhone SE', 375, 667], ['iPhone 16', 393, 852], ['iPhone 16 Pro Max', 440, 956],
  ['Pixel 9', 412, 924], ['Pixel 9 Pro', 427, 952], ['Pixel 10', 412, 924], ['Pixel 9 Pro Fold', 412, 922],
  ['Samsung Galaxy A55', 360, 800], ['Galaxy Z Fold 6', 412, 968],
  ['iPad Mini', 768, 1024], ['iPad Pro 13', 1032, 1376], ['Surface Pro 10', 960, 1440], ['Nest Hub Max', 1280, 800],
];
let device = 1; // what the Mobile button shows: iPhone 16 until another one is picked

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const ltr = (n) => { n.dir = 'ltr'; return n; };

let frameObserver = null;

function build(work, variants, { onClose } = {}) {
  const shell = el('div', 'cmp-shell');
  const stage = el('div', 'cmp-stage');
  const side = el('aside', 'cmp-side');

  const title = el('h2', 'cmp-title', work.title);
  title.tabIndex = -1;
  title.dir = 'auto';

  const sideHead = el('div', 'cmp-side-head');
  const metaGroup = el('div', 'cmp-side-meta');
  metaGroup.append(el('span', 'cmp-eyebrow', t('cmp.eyebrow')), title);
  sideHead.append(metaGroup);
  if (onClose) sideHead.append(closeButton('cmp-close', onClose));
  side.append(sideHead);
  const facts = workFacts(work);
  if (facts) side.append(facts);
  if (work.summary) {
    const summary = el('p', 'cmp-summary', work.summary);
    summary.dir = 'auto';
    side.append(summary);
  }

  const formatSlot = el('div', 'cmp-side-section');
  const actionsSlot = el('div', 'cmp-side-section cmp-actions');
  const filesSlot = el('div', 'cmp-side-section');
  const depsSlot = el('div', 'cmp-side-section');

  side.append(formatSlot, actionsSlot, filesSlot, depsSlot);
  const footerLinks = el('div', 'cmp-side-links');
  const fullLink = el('a', 'cmp-fullpage-link', `${t('cmp.full_page')} `);
  fullLink.appendChild(icon('external'));
  footerLinks.append(fullLink);
  const pageUrl = itemUrl(work);
  if (pageUrl && onClose) { // the inline showcase already is that page
    const pageLink = el('a', 'cmp-fullpage-link', t('cmp.view_page'));
    pageLink.href = pageUrl;
    footerLinks.append(pageLink);
  }
  side.append(footerLinks);
  shell.append(stage, side);

  // In a page the preview gets the full width: buttons sit above it, files and dependencies below.
  // The page already has the title and description, so they are not repeated.
  if (!onClose) {
    const toolbar = el('div', 'cmp-inline-bar');
    toolbar.append(actionsSlot, fullLink);
    const details = el('div', 'cmp-inline-details');
    details.append(formatSlot, filesSlot, depsSlot);
    shell.className = 'cmp-inline';
    shell.replaceChildren(toolbar, stage, details);
  }

  return {
    shell,
    title,
    // root is the element that carries .cmp-showcase (needed for the expand toggle).
    start: (root) => showVariant({ root, onClose, stage, formatSlot, actionsSlot, filesSlot, depsSlot, fullLink, work }, orderVariants(variants), 0),
  };
}

// Modal showcase. `variants` may be a promise; a spinner shows until it settles.
// onUnavailable() runs instead when there is nothing to show.
export function openShowcase(work, variants, { onUnavailable, container = document.body } = {}) {
  const dialog = el('dialog', 'cmp-showcase');
  dialog.setAttribute('aria-label', work.title);
  dialog.setAttribute('data-lenis-prevent', '');
  const close = () => dialog.close();
  dialog.appendChild(spinner(t('cmp.loading')));
  container.appendChild(dialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { frameObserver?.disconnect(); dialog.remove(); });
  // Close here: the mailto popup script in plugins.js otherwise swallows Escape.
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  dialog.showModal();

  return Promise.resolve(variants).catch(() => []).then((list) => {
    if (!dialog.open) return;
    if (!list?.length) {
      close();
      onUnavailable?.();
      return;
    }
    const view = build(work, list, { onClose: close });
    dialog.replaceChildren(view.shell);
    view.start(dialog);
    view.title.focus();
  });
}

// The same showcase as a block in the page (used by /ui-components/<slug>).
export function inlineShowcase(work, variants) {
  const root = el('div', 'cmp-showcase cmp-showcase--inline');
  const view = build(work, variants);
  root.append(view.shell);
  view.start(root);
  return root;
}

function closeButton(cls, onClose) {
  const b = el('button', `cmp-icon-btn ${cls}`);
  b.type = 'button';
  b.setAttribute('aria-label', t('cmp.close'));
  b.appendChild(icon('close'));
  b.addEventListener('click', onClose);
  return b;
}

function showVariant(slots, variants, index) {
  const { root, onClose, stage, formatSlot, actionsSlot, filesSlot, depsSlot, fullLink, work } = slots;
  const { slug } = work;
  frameObserver?.disconnect();
  const variant = variants[index];
  const files = orderFiles(sourceFiles(variant.files));
  let fileIndex = 0;
  let activeView = 'preview';
  let expanded = root.classList.contains('is-expanded');

  stage.replaceChildren();
  formatSlot.replaceChildren();
  actionsSlot.replaceChildren();
  filesSlot.replaceChildren();
  depsSlot.replaceChildren();

  if (variants.length > 1) {
    formatSlot.append(el('span', 'cmp-label', t('cmp.format')));
    const tabs = el('div', 'cmp-chips');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', t('cmp.format'));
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
  viewTabs.setAttribute('aria-label', t('cmp.view'));
  const prevBtn = el('button', 'cmp-seg-btn', t('cmp.preview'));
  prevBtn.type = 'button';
  prevBtn.setAttribute('role', 'tab');
  prevBtn.disabled = !doc;
  const codeBtn = el('button', 'cmp-seg-btn', t('cmp.code'));
  codeBtn.type = 'button';
  codeBtn.setAttribute('role', 'tab');
  viewTabs.append(prevBtn, codeBtn);

  const expandBtn = el('button', 'cmp-icon-btn cmp-expand');
  expandBtn.type = 'button';
  const paintExpand = () => {
    const label = t(expanded ? 'cmp.collapse' : 'cmp.expand');
    expandBtn.replaceChildren(icon(expanded ? 'collapse' : 'expand'));
    expandBtn.title = label;
    expandBtn.setAttribute('aria-label', label);
  };
  paintExpand();
  expandBtn.addEventListener('click', () => {
    expanded = !expanded;
    root.classList.toggle('is-expanded', expanded);
    paintExpand();
  });
  const sizes = el('div', 'cmp-seg cmp-sizes');
  sizes.setAttribute('role', 'group');
  sizes.setAttribute('aria-label', t('cmp.width'));
  const stageBody = el('div', 'cmp-stage-body');
  const picker = el('select', 'cmp-device-select');
  picker.setAttribute('aria-label', t('cmp.device'));
  const placeholder = new Option(t('cmp.devices'), '');
  placeholder.hidden = true;
  picker.append(placeholder, ...DEVICES.map(([name, w, h], i) => new Option(`${name} (${w} × ${h})`, String(i))));
  let frame = null;
  let loader = null;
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
  for (const [size, label] of [['desktop', t('cmp.desktop')], ['mobile', t('cmp.mobile')]]) {
    const b = el('button', 'cmp-seg-btn', label);
    b.type = 'button';
    b.dataset.size = size;
    b.addEventListener('click', () => { viewport = size; applyViewport(); });
    sizes.appendChild(b);
  }
  bar.append(viewTabs, sizes, picker);
  if (onClose) bar.append(expandBtn); // inline, the preview is already full width
  if (onClose) bar.append(closeButton('cmp-close cmp-close--bar', onClose));
  if (doc) ({ frame, loader } = liveFrame(doc, { className: 'cmp-preview-frame', title: t('cmp.frame_title') }));

  const pre = el('pre', 'cmp-source cmp-stage-code');
  const code = el('code');
  pre.tabIndex = 0;
  pre.dir = 'ltr'; // source code reads left to right in any language
  pre.appendChild(code);

  let viewportBox = null;
  if (frame) {
    viewportBox = el('div', 'cmp-viewport');
    deviceBox = el('div', 'cmp-device');
    deviceBox.append(frame, loader);
    viewportBox.appendChild(deviceBox);
    stageBody.appendChild(viewportBox);
    frameObserver = new ResizeObserver(fitFrame);
    frameObserver.observe(viewportBox);
  }
  const empty = el('p', 'cmp-empty', t('cmp.no_files'));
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
    const button = (cls, label) => {
      const n = el('button', cls, label);
      n.type = 'button';
      return n;
    };
    const copyButton = (cls, label, getText) => {
      const n = button(cls, label);
      let reset = 0;
      n.addEventListener('click', async () => {
        clearTimeout(reset);
        try {
          await navigator.clipboard.writeText(getText());
          live.textContent = t('cmp.copied');
          n.replaceChildren(`${t('cmp.copied_btn')} `, icon('check'));
        } catch {
          live.textContent = t('cmp.copy_failed_long');
          n.textContent = t('cmp.copy_failed');
        }
        reset = setTimeout(() => { n.textContent = label; }, 1600);
      });
      return n;
    };
    const many = files.length > 1;
    const copy = copyButton('cmp-btn-primary', many ? t('cmp.copy_files').replace('{n}', files.length) : t('cmp.copy_code'), () => bundleText(files));
    const prompt = copyButton('cmp-btn-secondary', t('cmp.copy_prompt'), () => {
      const path = itemUrl(work);
      return buildAiPrompt({
        title: work.title,
        summary: work.summary,
        format: FORMATS[variant.format]?.label || variant.format,
        dependencies: variant.dependencies,
        files,
        host: window.location.host,
        pageUrl: path ? `${window.location.origin}${path}` : '',
      });
    });
    prompt.title = t('cmp.prompt_hint');
    const dl = button('cmp-btn-secondary', many ? t('cmp.download_zip') : t('cmp.download_file'));
    dl.addEventListener('click', () => {
      const blob = many
        ? new Blob([zipFiles(files)], { type: 'application/zip' })
        : new Blob([files[0].source], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = el('a');
      a.href = url;
      a.download = many ? `${work.slug || 'component'}.zip` : downloadName(files[0].path);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    actionsSlot.append(copy, prompt, dl, live);

    const fileMeta = ltr(el('p', 'cmp-meta'));
    const fileTabs = ltr(el('div', 'cmp-chips'));
    fileTabs.setAttribute('role', 'group');
    fileTabs.setAttribute('aria-label', t('cmp.files'));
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
        if (!onClose) stage.scrollIntoView({ block: 'nearest' }); // the file list is below the code view
      });
      fileTabs.appendChild(b);
    });
    filesSlot.append(el('span', 'cmp-label', t('cmp.files')), fileTabs, fileMeta);
    paintFile();
  }

  const deps = Object.entries(variant.dependencies || {}).map(([k, v]) => `${k}@${v}`).join(', ');
  if (deps) {
    depsSlot.append(el('span', 'cmp-label', t('cmp.dependencies')), ltr(el('p', 'cmp-meta', deps)));
  }

  applyViewport();
  syncView();
}
