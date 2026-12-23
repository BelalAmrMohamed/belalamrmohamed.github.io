// /component-view?slug=<slug>&format=<format>: one component filling the window.
// The component stays in a sandboxed frame (sandbox="allow-scripts", no allow-same-origin),
// so it never runs with this site's origin.
import { getClient, fetchComponentVariants } from './portfolio-repo.js';
import { isValidSlug } from './item-path.js';
import { orderVariants, previewDocument } from './component-model.js';

const status = document.getElementById('cvStatus');
const params = new URLSearchParams(window.location.search);

async function load() {
  const slug = params.get('slug');
  if (!isValidSlug(slug)) { status.textContent = 'Component not found.'; return; }
  const client = await getClient();
  const { data, error } = await client.from('portfolio_projects').select('id, title')
    .eq('work_type', 'ui_component').eq('slug', slug).eq('is_published', true).neq('status', 'archived').maybeSingle();
  if (error) throw error;
  if (!data) { status.textContent = 'Component not found.'; return; }
  const variants = orderVariants((await fetchComponentVariants([data.id]))[data.id] || []);
  const wanted = variants.find((v) => v.format === params.get('format'));
  const doc = [wanted, ...variants].filter(Boolean).map((v) => previewDocument(v)).find(Boolean);
  if (!doc) { status.textContent = 'This component has no preview.'; return; }
  document.title = `${data.title} | Belal Amr`;
  const frame = document.createElement('iframe');
  frame.className = 'cv-frame';
  frame.setAttribute('sandbox', 'allow-scripts'); // deliberately NOT allow-same-origin
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = data.title;
  frame.srcdoc = doc;
  document.getElementById('cvMain').appendChild(frame);
  status.hidden = true;
}

load().catch((error) => {
  console.error('Failed to load component', error);
  status.textContent = 'This component is temporarily unavailable. Please try again later.';
});
