import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler } from '../api/mcp-admin.js';
import { loadItem, mcpClient, publish } from '../scripts/publish-showcase.mjs';

const DEFAULTS = {
  portfolio_projects: { summary: '', status: 'active', sort_order: 0, is_published: true },
  portfolio_assets: { alt_text: '', caption: '', sort_order: 0 },
  portfolio_component_variants: { dependencies: {}, build_state: 'none', sort_order: 0 },
  portfolio_component_files: { is_entry: false, sort_order: 0 },
};

function fakeSupabase() {
  const db = {}; const objects = new Set(); let n = 0;
  const table = (name) => (db[name] ||= []);
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  function from(name) {
    const filters = []; let op = 'select'; let payload; let one = false;
    const q = {
      select: () => q,
      insert: (row) => { op = 'insert'; payload = row; return q; },
      update: (values) => { op = 'update'; payload = values; return q; },
      delete: () => { op = 'delete'; return q; },
      eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
      neq: (k, v) => { filters.push((r) => r[k] !== v); return q; },
      in: (k, v) => { filters.push((r) => v.includes(r[k])); return q; },
      order: () => q, limit: () => q, or: () => q,
      single: () => { one = true; return q; },
      maybeSingle: () => { one = true; return q; },
      then: (done, reject) => {
        let rows = table(name).filter((r) => filters.every((f) => f(r)));
        if (op === 'insert') {
          rows = [].concat(payload).map((p) => ({ id: uuid(), updated_at: new Date().toISOString(), ...DEFAULTS[name], ...p }));
          table(name).push(...rows);
        }
        if (op === 'update') rows.forEach((r) => Object.assign(r, payload));
        if (op === 'delete') db[name] = table(name).filter((r) => !rows.includes(r));
        const data = rows.map((r) => ({ ...r }));
        return Promise.resolve({ data: one ? data[0] || null : data, error: null }).then(done, reject);
      },
    };
    return q;
  }
  const storage = { from: (bucket) => ({
    createSignedUploadUrl: async (path) => ({ data: { signedUrl: `https://upload.test/${bucket}/${path}` }, error: null }),
    list: async (folder) => ({ data: [...objects].filter((k) => k.startsWith(`${bucket}/${folder}/`)).map((k) => ({ name: k.split('/').pop() })), error: null }),
    remove: async () => ({ error: null }),
  }) };
  return { db, objects, client: { from, storage, rpc: async () => ({ data: null, error: null }) } };
}

function server(fake) {
  const handler = createHandler({ env: { MCP_ADMIN_TOKEN: 'secret' }, getClient: () => fake.client });
  return async (url, init) => {
    if (init.method === 'PUT') { fake.objects.add(url.replace('https://upload.test/', '')); return { ok: true }; }
    let status = 200; let body = null;
    const res = { setHeader() {}, status(c) { status = c; return this; }, json(b) { body = b; }, end() {} };
    await handler({ method: 'POST', headers: init.headers, body: JSON.parse(init.body) }, res);
    return { ok: status < 300, status, json: async () => body };
  };
}

async function folder(meta, files) {
  const dir = await mkdtemp(join(tmpdir(), 'showcase-'));
  await writeFile(join(dir, 'meta.json'), JSON.stringify(meta));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

const quiet = () => {};
const run = async (fake, dir, slug, options = {}) => {
  const fetchImpl = server(fake);
  await publish(await loadItem(dir, slug), mcpClient('https://mcp.test', 'secret', fetchImpl), { fetchImpl, log: quiet, ...options });
};

test('component: draft, publish, re-run without duplicates, live guard', async () => {
  const fake = fakeSupabase();
  const dir = await folder({ work_type: 'ui_component', title: 'Bulb', assets: [{ file: 'media/c.webp', role: 'cover' }] },
    { 'media/c.webp': 'img', 'html_css_js/index.html': '<p>hi</p>', 'html_css_js/a.js': '1' });
  await run(fake, dir, 'bulb');
  assert.equal(fake.db.portfolio_projects[0].is_published, false);
  await run(fake, dir, 'bulb', { publish: true });
  assert.equal(fake.db.portfolio_projects[0].is_published, true);
  assert.equal(fake.db.portfolio_assets.length, 1);
  assert.equal(fake.db.portfolio_component_files.length, 3);
  await assert.rejects(run(fake, dir, 'bulb'), /force-live/);
});

test('website: cannot publish without an image, then can', async () => {
  const fake = fakeSupabase();
  const bare = await folder({ work_type: 'website', title: 'Site' }, {});
  await assert.rejects(run(fake, bare, 'site', { publish: true }), /image asset/);
  const full = await folder({ work_type: 'website', title: 'Site', assets: [{ file: 'media/c.png', role: 'cover' }] }, { 'media/c.png': 'x' });
  await run(fake, full, 'site', { publish: true });
  assert.equal(fake.db.portfolio_projects[0].is_published, true);
});
