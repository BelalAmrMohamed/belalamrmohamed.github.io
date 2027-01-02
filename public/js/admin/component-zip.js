// Reads a component ZIP in the browser. Pure (no DOM, no network).
//   meta.json (optional), cover.mp4 (default looping video cover, <= 3 MB, 4:3) +
//   cover.png|jpg|webp (required poster frame with cover.mp4; still accepted alone
//   for older image-only ZIPs), and the source files, either in html_css_js/ and
//   react_ts_tailwind/ folders or loose (any .tsx/.jsx means React).
//   React only: demo.tsx beside the sources renders the preview with sample props.
import { FORMATS, PREVIEW_FILE, MAX_PREVIEW_CHARS, validateVariantDraft, formatDependencies } from '../site/component-model.js';
import { isValidSlug } from '../site/item-path.js';

const MAX_ENTRIES = 100;
const MAX_BYTES = 5 * 1048576;
export const COVER_VIDEO_ZIP_MAX_BYTES = 3 * 1048576;
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const COVER = /^(media\/)?(cover|thumbnail)\.(png|jpe?g|webp)$/i;
const COVER_VIDEO = /^(media\/)?(cover|thumbnail)\.mp4$/i;

async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) throw new Error('A file in the ZIP is larger than 5 MB.');
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export async function readZip(buffer) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a ZIP file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('The ZIP file is damaged.');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const path = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength)).replace(/\\/g, '/');
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (path.endsWith('/') || /(^|\/)(\.|__MACOSX)/.test(path)) continue;
    if (flags & 1) throw new Error('Password-protected ZIP files are not supported.');
    if (method !== 0 && method !== 8) throw new Error(`Unsupported compression for ${path}.`);
    if (entries.length >= MAX_ENTRIES) throw new Error(`The ZIP has more than ${MAX_ENTRIES} files.`);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = new Uint8Array(buffer, start, size);
    const bytes = method === 8 ? await inflate(raw) : raw.slice();
    if (bytes.length > MAX_BYTES) throw new Error(`${path} is larger than 5 MB.`);
    entries.push({ path, bytes });
  }
  return entries;
}

const slugify = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

// What uploading `plan` would change. `existing` is the stored variants with their files.
export function diffUpload(plan, existing = []) {
  const same = (a, b) => String(a).replace(/\r\n/g, '\n') === String(b).replace(/\r\n/g, '\n');
  const formats = plan.variants.map((v) => {
    const old = existing.find((e) => e.format === v.format);
    const before = new Map((old?.files || []).filter((f) => f.path !== PREVIEW_FILE).map((f) => [f.path, f.source]));
    const files = v.files.map((f) => ({ path: f.path, status: !before.has(f.path) ? 'added' : same(before.get(f.path), f.source) ? 'same' : 'changed' }));
    for (const path of before.keys()) if (!v.files.some((f) => f.path === path)) files.push({ path, status: 'removed' });
    return { format: v.format, isNew: !old, files };
  });
  const untouched = existing.map((e) => e.format).filter((f) => !plan.variants.some((v) => v.format === f));
  return { formats, untouched };
}

// Returns { slug, fields, title, cover, coverVideo, variants } or throws with a message for the user.
export function planComponent(entries, zipName = '') {
  // "Compress folder" wraps everything in that folder.
  const top = entries[0]?.path.split('/')[0];
  const wrapped = entries.length && !Object.hasOwn(FORMATS, top) && !['src', 'media'].includes(top) && entries.every((e) => e.path.startsWith(`${top}/`));
  const files = new Map(entries.map((e) => [wrapped ? e.path.slice(top.length + 1) : e.path, e.bytes]));
  const text = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

  let meta = {};
  if (files.has('meta.json')) {
    try { meta = JSON.parse(text(files.get('meta.json'))); } catch { throw new Error('meta.json is not valid JSON.'); }
  }
  const name = (wrapped ? top : zipName.replace(/\.zip$/i, ''));
  const slug = meta.slug || slugify(name);
  if (!isValidSlug(slug)) throw new Error('Set "slug" in meta.json (lowercase letters, digits and hyphens).');

  const coverPath = [...files.keys()].find((p) => COVER.test(p));
  const cover = coverPath ? { name: coverPath.split('/').pop(), type: IMAGE_TYPES[coverPath.split('.').pop().toLowerCase()], bytes: files.get(coverPath) } : null;

  const coverVideoPath = [...files.keys()].find((p) => COVER_VIDEO.test(p));
  let coverVideo = null;
  if (coverVideoPath) {
    const videoBytes = files.get(coverVideoPath);
    if (videoBytes.length === 0) throw new Error(`${coverVideoPath} is empty.`);
    if (videoBytes.length > COVER_VIDEO_ZIP_MAX_BYTES) {
      throw new Error(`${coverVideoPath} is ${(videoBytes.length / 1048576).toFixed(1)} MB. Cover videos in ZIPs must be under 3 MB.`);
    }
    if (!cover) {
      throw new Error('Include cover.png (4:3 poster frame) when cover.mp4 is in the ZIP.');
    }
    coverVideo = { name: coverVideoPath.split('/').pop(), type: 'video/mp4', bytes: videoBytes };
  }

  const sources = [...files.keys()].filter((p) => p !== 'meta.json' && !COVER.test(p) && !COVER_VIDEO.test(p) && !p.startsWith('media/'));
  const foldered = Object.keys(FORMATS).filter((f) => sources.some((p) => p.startsWith(`${f}/`)));
  const formats = foldered.length ? foldered : [sources.some((p) => /\.(tsx|jsx)$/i.test(p)) ? 'react_ts_tailwind' : 'html_css_js'];

  const variants = formats.map((format) => {
    const prefix = foldered.length ? `${format}/` : '';
    let demo = '';
    let preview = '';
    const rows = [];
    for (const full of sources.filter((p) => p.startsWith(prefix)).sort()) {
      const path = full.slice(prefix.length);
      let source;
      try { source = text(files.get(full)); } catch { throw new Error(`${full} is not a text file.`); }
      if (format === 'react_ts_tailwind' && path === 'demo.tsx') demo = source;
      else if (path === 'preview.html') preview = source;
      else rows.push({ path, source, is_entry: false });
    }
    const wanted = meta.entry?.[format];
    const entry = wanted ? rows.find((f) => f.path === wanted)
      : format === 'html_css_js'
        ? rows.find((f) => f.path === 'index.html') || rows.find((f) => /\.html$/i.test(f.path))
        : rows.find((f) => /\.(tsx|jsx)$/i.test(f.path));
    if (!entry) throw new Error(`${FORMATS[format].label}: ${wanted ? `entry file ${wanted} not found.` : 'no entry file found.'}`);
    entry.is_entry = true;
    rows.sort((a, b) => b.is_entry - a.is_entry);
    const deps = meta.dependencies?.[format] || {};
    const errors = validateVariantDraft({ preview: '', depsText: formatDependencies(deps), files: rows });
    if (preview.length > MAX_PREVIEW_CHARS) errors.push('preview.html is too large.');
    if (errors.length) throw new Error(`${FORMATS[format].label}: ${errors[0]}`);
    return { format, files: rows, dependencies: deps, demo, preview };
  });

  const fields = {};
  for (const key of ['title', 'summary', 'category', 'project_url', 'github_url']) {
    if (meta[key] !== undefined) fields[key] = String(meta[key]);
  }
  const title = fields.title || slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return { slug, title, fields, cover, coverVideo, variants };
}
