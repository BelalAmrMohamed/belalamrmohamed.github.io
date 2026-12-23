// Pure helpers for work detail URLs (/<category>/<slug>).
// Shared between the browser (detail-page, category-page) and Node (build script, tests).

export const TYPE_TO_SEGMENT = Object.freeze({
  website: 'websites',
  app_tool: 'apps-tools',
  graphic_case: 'graphic-designs',
  ui_component: 'ui-components',
  edited_video: 'videos',
});

export const SEGMENT_TO_TYPE = Object.freeze(
  Object.fromEntries(Object.entries(TYPE_TO_SEGMENT).map(([type, seg]) => [seg, type]))
);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidSlug(slug) {
  return typeof slug === 'string' && slug.length > 0 && slug.length <= 100 && SLUG_RE.test(slug);
}

export function itemUrl(work) {
  if (!work) return null;
  const segment = TYPE_TO_SEGMENT[work.work_type];
  if (!segment || !isValidSlug(work.slug)) return null;
  return `/${segment}/${work.slug}`;
}

export function parseItemPath(pathname) {
  if (typeof pathname !== 'string') return null;
  const clean = pathname.replace(/\/+$/, '');
  const match = clean.match(/^\/([^/]+)\/([^/]+)$/);
  if (!match) return null;
  const [, segment, rawSlug] = match;
  const workType = SEGMENT_TO_TYPE[segment];
  if (!workType) return null;
  let slug = rawSlug;
  try { slug = decodeURIComponent(rawSlug); } catch { return null; }
  if (!isValidSlug(slug)) return null;
  return { workType, segment, slug };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
