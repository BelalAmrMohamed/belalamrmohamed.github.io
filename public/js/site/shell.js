// Shared header/footer for the category pages (single source for navigation,
// so links and active state cannot drift between pages). index.html carries the same
// markup statically; keep it in sync with WORK_LINKS/NAV_LINKS.
import { WORK_TYPES } from './portfolio-repo.js';
import { initI18n, isI18nDisabled, t, getLang } from './i18n.js';

// Work-type pages live in the "Work" dropdown; everything else is a top-level link.
export const WORK_LINKS = [
  { href: WORK_TYPES.website.path, label: 'Websites', desc: 'Sites and web builds', titleKey: 'nav.work.websites.title', descKey: 'nav.work.websites.desc' },
  { href: WORK_TYPES.app_tool.path, label: 'Apps & Tools', desc: 'Web apps and utilities', titleKey: 'nav.work.apps.title', descKey: 'nav.work.apps.desc' },
  { href: WORK_TYPES.graphic_case.path, label: 'Graphic Designs', desc: 'Branding and visual cases', titleKey: 'nav.work.graphics.title', descKey: 'nav.work.graphics.desc' },
  { href: WORK_TYPES.ui_component.path, label: 'UI Components', desc: 'Previews with source', titleKey: 'nav.work.components.title', descKey: 'nav.work.components.desc' },
  { href: WORK_TYPES.edited_video.path, label: 'Videos', desc: 'YouTube and edited videos', titleKey: 'nav.work.videos.title', descKey: 'nav.work.videos.desc' },
];
export const NAV_LINKS = [
  { href: '/#about', label: 'About', i18nKey: 'nav.about' },
  { href: '/#contact', label: 'Say Hello', i18nKey: 'nav.contact' },
];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

function navLink(link, currentPath) {
  const li = el('li');
  const cls = [link.className, link.href === currentPath ? 'current' : ''].filter(Boolean).join(' ');
  if (cls) li.className = cls;
  const attrs = { href: link.href };
  if (link.i18nKey) attrs['data-i18n'] = link.i18nKey;
  const a = el('a', attrs, link.label);
  if (link.href === currentPath) a.setAttribute('aria-current', 'page');
  li.appendChild(a);
  return li;
}

function workMenu(currentPath) {
  const active = WORK_LINKS.some((l) => l.href === currentPath);
  const li = el('li', { class: `has-menu${active ? ' current' : ''}` });
  const trigger = el('a', { href: '/#works', class: 'nav-trigger', 'aria-expanded': 'false', 'aria-controls': 'nav-work', 'data-i18n': 'nav.work' }, 'Work');
  const panel = el('div', { class: 'nav-panel', id: 'nav-work' });
  WORK_LINKS.forEach((l) => {
    const a = el('a', { href: l.href }, el('strong', { 'data-i18n': l.titleKey }, l.label), el('small', { 'data-i18n': l.descKey }, l.desc));
    if (l.href === currentPath) a.setAttribute('aria-current', 'page');
    panel.appendChild(a);
  });
  li.append(trigger, panel);
  return li;
}

function langToggleBtn(extraClass = '') {
  const isAr = getLang() === 'ar';
  return el('button', {
    type: 'button',
    class: `lang-toggle${extraClass ? ` ${extraClass}` : ''}`,
    'data-lang-toggle': '',
    lang: isAr ? 'en' : 'ar',
    'aria-label': isAr ? 'Switch to English' : 'التبديل إلى العربية',
    'aria-pressed': String(isAr),
  }, isAr ? 'EN' : 'العربية');
}

/** Builds the site header. `extra` is an optional last <li> (admin uses it for the account). */
export function renderHeader(header, { currentPath = '/', links = NAV_LINKS, extra } = {}) {
  // main.js binds the mobile toggle before this header exists, so nav.js owns it.
  document.body.dataset.shellNav = '1';
  header.className = 's-header';
  const showLang = !isI18nDisabled() && !extra;
  const mobileChildren = [
    el('span', { class: 'mobile-home-link' }, el('a', { href: '/', 'data-i18n': 'nav.brand' }, 'Belal.')),
  ];
  if (showLang) mobileChildren.push(langToggleBtn('lang-toggle--mobile'));
  mobileChildren.push(
    el('a', { class: 'mobile-menu-toggle', href: '#0', 'aria-label': 'Toggle menu' }, el('span', { 'data-i18n': 'nav.menu' }, 'Menu')),
  );
  const mobile = el('div', { class: 'header-mobile' }, ...mobileChildren);
  const ul = el('ul', {}, el('li', {}, el('a', { href: '/', class: 'home-link', 'data-i18n': 'nav.brand' }, 'Belal.')));
  ul.appendChild(workMenu(currentPath));
  links.forEach((link) => ul.appendChild(navLink(link, currentPath)));
  if (extra) {
    ul.appendChild(extra);
  } else if (showLang) {
    ul.appendChild(el('li', { class: 'nav-lang' }, langToggleBtn()));
  }
  const nav = el('nav', { class: 'column lg-12 main-nav', 'aria-label': 'Primary' }, ul);
  header.replaceChildren(mobile, el('div', { class: 'row wide main-nav-wrap' }, nav));
}

export function renderShell() {
  const currentPath = window.location.pathname.replace(/\/$/, '') || '/';
  const header = document.querySelector('[data-site-header]');
  if (header) renderHeader(header, { currentPath });
  const footer = document.querySelector('[data-site-footer]');
  if (footer) {
    footer.className = 's-footer';
    footer.replaceChildren(el('div', { class: 'row' },
      el('div', { class: 'column ss-copyright' },
        el('span', {}, `© `, el('span', { 'data-i18n': 'footer.name' }, t('footer.name')), ` ${new Date().getFullYear()}`),
        el('a', { href: '/admin', class: 'footer-admin-link', 'data-i18n': 'footer.admin' }, t('footer.admin')))));
  }
  initI18n();
}
