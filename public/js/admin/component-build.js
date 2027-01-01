// Asks the server to build a preview page from component files.
import { client } from './api.js';
import { GENERATED_PREVIEW } from '../site/component-model.js';

// `previous` is the stored preview: a generated one remembers its demo and body class.
export async function buildPreview(format, files, previous = '', options = {}) {
  let kept = {};
  const marker = GENERATED_PREVIEW.exec(previous || '');
  if (marker) {
    try { kept = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(marker[1]), (c) => c.charCodeAt(0)))); } catch { /* defaults */ }
  }
  const { data } = await client.auth.getSession();
  const res = await fetch('/api/preview-build', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data?.session?.access_token || ''}` },
    body: JSON.stringify({ format, files, ...kept, ...options }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.html) throw new Error(body?.error || `Preview build failed (HTTP ${res.status}).`);
  return body.html;
}
