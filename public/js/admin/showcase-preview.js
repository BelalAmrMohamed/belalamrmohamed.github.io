// The public pages' showcase, inside the dashboard. The public styles live in a shadow
// root so they cannot restyle the dashboard (and the dashboard cannot restyle them).
import { client } from './api.js';
import { useClient, fetchComponentVariants } from '../site/portfolio-repo.js';
import { createPreview } from '../site/preview-dialog.js';
import { createWorkRenderer } from '../site/work-render.js';
import { openShowcase } from '../site/showcase.js';
import { toast } from './ui.js';

// What styles.css provides on the public pages and category-pages.css relies on.
const BASE = `
:host { all: initial; --font-1: "Public Sans", system-ui, sans-serif; --font-2: "DM Serif Display", Georgia, serif;
  --color-1: hsl(36 72% 70%); --color-text: #a1a1aa; --color-text-dark: #f4f4f5; --color-gray-9: #1c1d22;
  --color-border: rgba(255,255,255,.08); color-scheme: dark; }
dialog { font: 400 16px/1.6 var(--font-1); }
*, *::before, *::after { box-sizing: border-box; }
h2, p { margin: 0; }
h2 { font-family: var(--font-2); font-weight: 400; }
a { text-decoration: none; }
button, select { font: inherit; cursor: pointer; }
img, video { max-width: 100%; }
`;

let setup = null;

async function createHost() {
  useClient(client);
  const response = await fetch('/css/category-pages.css');
  if (!response.ok) throw new Error('Showcase styles could not be loaded.');
  // The public pages use 1rem = 10px; the dashboard uses 16px.
  const css = (await response.text()).replace(/(\d*\.?\d+)rem\b/g, (_, n) => `${Number((n * 10).toFixed(3))}px`);
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${css}\n${BASE}`;
  root.append(style);
  // Links open in a new tab so the dashboard stays where it is.
  root.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (link) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  }, true);
  document.body.append(host);
  return root;
}

const lockScroll = (on) => { document.documentElement.style.overflow = on ? 'hidden' : ''; };

function openPreview(root, list, project, trigger) {
  const dialog = document.createElement('dialog');
  dialog.className = 'pv';
  dialog.setAttribute('aria-labelledby', 'workDialogTitle');
  root.append(dialog);
  dialog.addEventListener('close', () => { lockScroll(false); dialog.remove(); });
  createPreview(dialog, { render: createWorkRenderer() }).open(list, list.indexOf(project), trigger);
  lockScroll(true);
}

export async function showProject(project, siblings, trigger) {
  try {
    setup ||= createHost();
    const root = await setup;
    if (project.work_type !== 'ui_component') {
      const list = siblings.filter((p) => p.work_type !== 'ui_component');
      openPreview(root, list, project, trigger);
      return;
    }
    const variants = fetchComponentVariants([project.id]).then((byProject) => byProject[project.id] || []);
    lockScroll(true);
    openShowcase(project, variants, {
      container: root,
      onUnavailable: () => openPreview(root, [project], project, trigger),
    });
    root.querySelector('dialog.cmp-showcase')?.addEventListener('close', () => {
      lockScroll(false);
      trigger?.focus({ preventScroll: true });
    });
  } catch (error) {
    setup = null;
    lockScroll(false);
    console.error('Showcase failed', error);
    toast(`Could not open the showcase. ${error.message}`, { kind: 'error' });
  }
}
