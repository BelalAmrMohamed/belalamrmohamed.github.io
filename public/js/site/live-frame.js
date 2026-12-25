// A sandboxed preview frame with a spinner over it until the component has had time to paint.
// React previews download their libraries first, so they can stay blank for a few seconds.
const SETTLE_MS = 300; // after load: React renders and Tailwind styles on the next ticks
const GIVE_UP_MS = 20000;

export function spinner(label = 'Loading preview…') {
  const box = document.createElement('div');
  box.className = 'cmp-loading';
  box.setAttribute('role', 'status');
  const ring = document.createElement('span');
  ring.className = 'cmp-loading__ring';
  ring.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'visually-hidden';
  text.textContent = label;
  box.append(ring, text);
  return box;
}

// Returns { frame, loader }: append both to the same positioned box.
export function liveFrame(doc, { className = '', title = '' } = {}) {
  const frame = document.createElement('iframe');
  frame.className = className;
  frame.setAttribute('sandbox', 'allow-scripts'); // deliberately NOT allow-same-origin
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = title;
  const loader = spinner();
  const done = () => { clearTimeout(timer); loader.remove(); };
  const timer = setTimeout(done, GIVE_UP_MS);
  frame.addEventListener('load', () => setTimeout(done, SETTLE_MS), { once: true });
  frame.srcdoc = doc;
  return { frame, loader };
}
