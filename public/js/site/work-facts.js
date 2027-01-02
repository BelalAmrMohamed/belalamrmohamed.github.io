// A work item's type name, and the category + slug list shown in every showcase.
import { t } from './i18n.js';

const TYPE_KEYS = {
  website: 'nav.work.websites.title',
  app_tool: 'nav.work.apps.title',
  graphic_case: 'nav.work.graphics.title',
  ui_component: 'nav.work.components.title',
  edited_video: 'nav.work.videos.title',
  youtube_video: 'nav.work.videos.title',
};

export const typeKey = (work) => TYPE_KEYS[work.work_type] || null;

export function typeLabel(work) {
  const key = typeKey(work);
  return key ? t(key) : '';
}

// Returns null when the item has neither.
export function workFacts(work) {
  const rows = [[t('pv.category'), work.category, 'auto'], [t('pv.slug'), work.slug, 'ltr']].filter(([, value]) => value);
  if (!rows.length) return null;
  const list = document.createElement('dl');
  list.className = 'pv-facts';
  for (const [label, value, dir] of rows) {
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    detail.dir = dir;
    list.append(term, detail);
  }
  return list;
}
