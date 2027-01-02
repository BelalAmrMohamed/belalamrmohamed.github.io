import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpDispatcher, negotiateProtocolVersion } from '../api/_lib/mcpProtocol.js';
import { createHandler as createPublicHandler } from '../api/mcp.js';
import { createHandler as createAdminHandler } from '../api/mcp-admin.js';
import { createHandler as createOAuthMetadataHandler } from '../api/oauth-protected-resource.js';
import { createAdminMcpDispatcher } from '../api/_lib/mcpAdmin.js';
import { hashToken } from '../api/_lib/portfolioData.js';

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: null,
    ended: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v; return this; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; this.ended = true; return this; },
    end() { this.ended = true; return this; },
  };
}

function createFakeSupabase({ projects = [], variants = [], files = [], settings = [], testimonials = [], videos = [], validTokenHash = null } = {}) {
  const state = {
    projects: projects.map((p) => ({ ...p })),
    variants: variants.map((v) => ({ ...v })),
    files: files.map((f) => ({ ...f })),
    settings: settings.map((s) => ({ ...s })),
    testimonials: testimonials.map((t) => ({ ...t })),
    videos: videos.map((v) => ({ ...v })),
    audits: [],
    idSeq: 1,
  };

  function makeQuery(table) {
    const filters = [];
    let selected = null;
    let insertPayload = null;
    let updatePayload = null;
    let isDelete = false;
    let limitN = null;

    const getRows = () => state[table] || [];
    const setRows = (next) => { state[table] = next; };

    const matches = (row) => filters.every((fn) => fn(row));

    const execute = () => {
      if (insertPayload !== null) {
        const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
        const inserted = items.map((item) => {
          const row = {
            id: item.id || `${table}-${state.idSeq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...item,
          };
          getRows().push(row);
          return row;
        });
        return Array.isArray(insertPayload) ? inserted : inserted[0];
      }
      if (updatePayload !== null) {
        const matched = getRows().filter(matches);
        for (const r of matched) {
          Object.assign(r, updatePayload, { updated_at: new Date().toISOString() });
        }
        return matched;
      }
      if (isDelete) {
        const kept = getRows().filter((r) => !matches(r));
        const removed = getRows().filter(matches);
        setRows(kept);
        return removed;
      }
      let rows = getRows().filter(matches);
      if (limitN !== null) rows = rows.slice(0, limitN);
      return rows;
    };

    const q = {
      select(cols) { selected = cols; return q; },
      eq(col, val) { filters.push((r) => r[col] === val); return q; },
      neq(col, val) { filters.push((r) => r[col] !== val); return q; },
      in(col, vals) { filters.push((r) => vals.includes(r[col])); return q; },
      order() { return q; },
      limit(n) { limitN = n; return q; },
      insert(payload) { insertPayload = payload; return q; },
      update(payload) { updatePayload = payload; return q; },
      delete() { isDelete = true; return q; },
      async maybeSingle() {
        const out = execute();
        const row = Array.isArray(out) ? (out[0] || null) : (out || null);
        return { data: row, error: null };
      },
      async single() {
        const out = execute();
        const row = Array.isArray(out) ? out[0] : out;
        if (!row) return { data: null, error: { message: 'Not found' } };
        return { data: row, error: null };
      },
      then(resolve, reject) {
        try {
          const out = execute();
          return Promise.resolve({ data: out, error: null }).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).then(resolve, reject);
        }
      },
    };
    return q;
  }

  return {
    state,
    from(table) {
      const map = {
        portfolio_projects: 'projects',
        portfolio_component_variants: 'variants',
        portfolio_component_files: 'files',
        portfolio_settings: 'settings',
        portfolio_testimonials: 'testimonials',
        youtube_videos: 'videos',
      };
      return makeQuery(map[table] || table);
    },
    async rpc(fn, params) {
      if (fn === 'mcp_verify_admin_token') {
        if (validTokenHash && params.p_token_hash === validTokenHash) {
          return { data: [{ token_id: 'tok-1', label: 'Test Token', created_by: 'admin@example.com' }], error: null };
        }
        return { data: [], error: null };
      }
      if (fn === 'mcp_audit_log') {
        state.audits.push(params);
        return { data: null, error: null };
      }
      if (fn === 'consume_mcp_public_quota') {
        return { data: [{ allowed: true, ip_usage: 1 }], error: null };
      }
      return { data: null, error: { message: `Unknown rpc ${fn}` } };
    },
  };
}

test('negotiateProtocolVersion picks supported version or falls back', () => {
  assert.equal(negotiateProtocolVersion('2025-11-25'), '2025-11-25');
  assert.equal(negotiateProtocolVersion('2099-01-01'), '2025-06-18');
});

test('public MCP exposes tools, resources, prompts and hides drafts and private settings', async () => {
  const db = createFakeSupabase({
    projects: [
      { id: 'p1', slug: 'glow-button', title: 'Glow Button', summary: 'Nice button', category: 'Buttons', status: 'featured', is_published: true, work_type: 'ui_component', updated_at: '2026-01-01T00:00:00Z' },
      { id: 'p2', slug: 'secret-draft', title: 'Secret Draft', summary: 'Hidden', category: 'Buttons', status: 'active', is_published: false, work_type: 'ui_component', updated_at: '2026-01-01T00:00:00Z' },
    ],
    variants: [
      { id: 'v1', portfolio_project_id: 'p1', format: 'react_ts_tailwind', entry_file: 'src/Glow.tsx', dependencies: { react: '18.3.1' }, build_state: 'built', sort_order: 0 },
    ],
    files: [
      { id: 'f1', variant_id: 'v1', path: 'src/Glow.tsx', source: 'export function Glow() { return null; }', is_entry: true, sort_order: 0, updated_at: '2026-01-01T00:00:00Z' },
      { id: 'f2', variant_id: 'v1', path: '.preview/index.html', source: '<div>preview</div>', is_entry: false, sort_order: -1, updated_at: '2026-01-01T00:00:00Z' },
    ],
    settings: [
      { key: 'site_title', value: 'Belal Amr', is_public: true },
      { key: 'about_bio', value: 'Full-stack developer.', is_public: true },
      { key: 'ai_extra_instructions', value: 'TOP_SECRET_PRIVATE_PROMPT', is_public: false },
    ],
  });

  const handler = createPublicHandler({
    env: { NEXT_PUBLIC_SITE_URL: 'https://belal-amr.vercel.app' },
    getClient: () => db,
    checkQuota: async () => ({ allowed: true, ipUsage: 1, limit: 300 }),
  });

  const call = async (method, params = {}, id = 1) => {
    const res = createMockRes();
    await handler({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id, method, params } }, res);
    return res;
  };

  const initRes = await call('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(initRes.statusCode, 200);
  assert.equal(initRes.body.result.serverInfo.name, 'belal-portfolio-public');

  const listRes = await call('tools/call', { name: 'list_ui_components', arguments: {} });
  const listData = JSON.parse(listRes.body.result.content[0].text);
  assert.equal(listData.count, 1);
  assert.equal(listData.components[0].slug, 'glow-button');
  assert.equal(listData.components[0].license, 'MIT');
  assert.equal(listData.components[0].variants[0].files[0].source, undefined); // metadata only

  const fileRes = await call('tools/call', {
    name: 'get_ui_component_file',
    arguments: { slug: 'glow-button', format: 'react_ts_tailwind', path: 'src/Glow.tsx' },
  });
  const fileData = JSON.parse(fileRes.body.result.content[0].text);
  assert.match(fileData.file.source, /export function Glow/);

  const draftRes = await call('tools/call', { name: 'get_ui_component', arguments: { slug: 'secret-draft' } });
  assert.equal(draftRes.body.result.isError, true);

  const profileRes = await call('tools/call', { name: 'get_profile', arguments: {} });
  assert.doesNotMatch(profileRes.body.result.content[0].text, /TOP_SECRET_PRIVATE_PROMPT/);
  assert.match(profileRes.body.result.content[0].text, /Full-stack developer/);

  const promptsRes = await call('prompts/list');
  assert.deepEqual(promptsRes.body.result.prompts.map((p) => p.name), ['use_component', 'find_component', 'about_belal']);
});

test('public MCP enforces rate limit with 429 and supports CORS preflight', async () => {
  const handler = createPublicHandler({
    env: {},
    getClient: () => createFakeSupabase(),
    checkQuota: async () => ({ allowed: false, ipUsage: 300, limit: 300 }),
  });

  const optRes = createMockRes();
  await handler({ method: 'OPTIONS', headers: { origin: 'https://example.com' } }, optRes);
  assert.equal(optRes.statusCode, 204);
  assert.equal(optRes.headers['access-control-allow-origin'], '*');

  const rlRes = createMockRes();
  await handler({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'ping' } }, rlRes);
  assert.equal(rlRes.statusCode, 429);
});

test('admin MCP rejects missing token, rejects service role key, and allows DB token', async () => {
  const rawToken = 'bam_mcp_' + 'a'.repeat(64);
  const serviceKey = 'sb_secret_never_allow';
  const db = createFakeSupabase({ validTokenHash: hashToken(rawToken) });

  const handler = createAdminHandler({
    env: {
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      VERCEL_DEPLOY_HOOK_URL: '',
    },
    getClient: () => db,
  });

  const noAuth = createMockRes();
  await handler({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, noAuth);
  assert.equal(noAuth.statusCode, 401);

  const svcAuth = createMockRes();
  await handler({ method: 'POST', headers: { authorization: `Bearer ${serviceKey}` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, svcAuth);
  assert.equal(svcAuth.statusCode, 403);

  const okRes = createMockRes();
  await handler({ method: 'POST', headers: { authorization: `Bearer ${rawToken}` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, okRes);
  assert.equal(okRes.statusCode, 200);
  const names = okRes.body.result.tools.map((t) => t.name);
  assert.ok(names.includes('admin_create_ui_component'));
  assert.ok(names.includes('admin_upsert_component_file'));
  assert.ok(names.includes('admin_patch_component_file'));
  assert.ok(names.includes('admin_archive_ui_component'));
});

test('admin MCP supports draft-first multi-file create, patch, preview, publish, and archive with audit log', async () => {
  const db = createFakeSupabase();
  const dispatcher = createAdminMcpDispatcher({
    getClient: () => db,
    env: { NEXT_PUBLIC_SITE_URL: 'https://belal-amr.vercel.app' },
  });
  const call = async (name, args) => {
    const out = await dispatcher.dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { actor: 'mcp:test' });
    return out.body.result;
  };

  // 1. Create draft without files
  const created = await call('admin_create_ui_component', { title: 'Pulse Card', slug: 'pulse-card', summary: 'A glowing card' });
  assert.equal(created.isError, undefined);
  const createdData = JSON.parse(created.content[0].text);
  assert.equal(createdData.component.is_published, false);

  // 2. Upload two files incrementally
  const f1 = await call('admin_upsert_component_file', {
    slug: 'pulse-card',
    format: 'react_ts_tailwind',
    path: 'src/PulseCard.tsx',
    source: 'export function PulseCard() { return <div>old</div>; }',
    is_entry: true,
  });
  assert.equal(f1.isError, undefined);
  const f2 = await call('admin_upsert_component_file', {
    slug: 'pulse-card',
    format: 'react_ts_tailwind',
    path: 'src/styles.ts',
    source: 'export const tone = "cyan";',
  });
  assert.equal(f2.isError, undefined);

  // 3. Patch one file surgically
  const patched = await call('admin_patch_component_file', {
    slug: 'pulse-card',
    format: 'react_ts_tailwind',
    path: 'src/PulseCard.tsx',
    find: '<div>old</div>',
    replace: '<div>new</div>',
  });
  assert.equal(patched.isError, undefined);
  assert.match(db.state.files[0].source, /<div>new<\/div>/);

  // 4. Invalid path rejected
  const badPath = await call('admin_upsert_component_file', {
    slug: 'pulse-card',
    format: 'react_ts_tailwind',
    path: '../hack.ts',
    source: 'x',
  });
  assert.equal(badPath.isError, true);

  // 5. Preview HTML
  const prev = await call('admin_set_component_preview', {
    slug: 'pulse-card',
    format: 'react_ts_tailwind',
    html: '<!doctype html><html><body>Pulse</body></html>',
  });
  assert.equal(prev.isError, undefined);

  // 6. Publish passes validation
  const pub = await call('admin_set_component_published', { slug: 'pulse-card', is_published: true, rebuild: false });
  assert.equal(pub.isError, undefined);
  assert.equal(JSON.parse(pub.content[0].text).component.is_published, true);

  // 7. Archive soft-deletes & unpublishes
  const arch = await call('admin_archive_ui_component', { slug: 'pulse-card', rebuild: false });
  assert.equal(arch.isError, undefined);
  const archData = JSON.parse(arch.content[0].text);
  assert.equal(archData.component.status, 'archived');
  assert.equal(archData.component.is_published, false);

  assert.ok(db.state.audits.length >= 6);
});

test('dispatcher handles notifications with 202 and unknown methods with -32601', async () => {
  const d = createMcpDispatcher({ name: 't', version: '1.0.0' });
  const notif = await d.dispatch({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif.status, 202);
  const unk = await d.dispatch({ jsonrpc: '2.0', id: 9, method: 'nope' });
  assert.equal(unk.body.error.code, -32601);
});

test('every script host previews may use is also allowed by the site CSP they inherit', async () => {
  const { readFile } = await import('node:fs/promises');
  const { PREVIEW_CSP, blockedScriptSources } = await import('../public/js/site/component-model.js');
  const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const siteCsp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value;
  const hosts = (csp) => /script-src ([^;]*)/.exec(csp)[1].split(' ').filter((s) => s.startsWith('https://'));
  for (const host of hosts(PREVIEW_CSP)) assert.ok(hosts(siteCsp).includes(host), host);
  assert.deepEqual(blockedScriptSources('<script src="https://cdn.jsdelivr.net/npm/x"></script>'), []);
  assert.equal(blockedScriptSources('<script src="https://unpkg.com/x"></script>').length, 1);
});

test('generated previews bundle component files and report bad imports', async () => {
  const { buildPreviewHtml, generatedPreviewOptions } = await import('../api/_lib/previewBuild.js');
  const files = [
    { path: 'src/A.tsx', source: "import { label } from './data';\nexport default function A() { return <nav>{label}</nav>; }", is_entry: true },
    { path: 'src/data.ts', source: "export const label: string = 'hello';", is_entry: false },
  ];
  const html = await buildPreviewHtml(files, { body_class: 'p-4' });
  assert.match(html, /hello/);
  assert.equal(generatedPreviewOptions(html).body_class, 'p-4');
  await assert.rejects(buildPreviewHtml([{ path: 'src/A.tsx', source: "import x from 'lodash'; export default () => x;", is_entry: true }]), /lodash/);
});

test('add_ui_component prompt works without a format', async () => {
  const admin = createAdminMcpDispatcher({ getClient: () => createFakeSupabase(), env: {} });
  const { body } = await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'add_ui_component', arguments: { title: 'X' } } });
  assert.match(body.result.messages[0].content.text, /decide yourself/);
});

test('generated preview is rebuilt when a source file changes, and the component timestamp moves', async () => {
  const db = createFakeSupabase({
    projects: [{ id: 'p1', slug: 'a', title: 'A', status: 'active', is_published: false, work_type: 'ui_component', updated_at: '2026-01-01T00:00:00Z' }],
    variants: [{ id: 'v1', portfolio_project_id: 'p1', format: 'react_ts_tailwind', entry_file: 'src/A.tsx', dependencies: {}, build_state: 'none' }],
    files: [{ id: 'f1', variant_id: 'v1', path: 'src/A.tsx', source: "export default function A() { return <nav>before</nav>; }", is_entry: true, sort_order: 0 }],
  });
  const admin = createAdminMcpDispatcher({ getClient: () => db, env: {} });
  const call = async (name, args) => (await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { slug: 'a', ...args } } }, { actor: 't' })).body.result;
  const preview = () => db.state.files.find((f) => f.path === '.preview/index.html').source;

  assert.ok(!(await call('admin_generate_component_preview', {})).isError);
  assert.match(preview(), /before/);
  await call('admin_patch_component_file', { format: 'react_ts_tailwind', path: 'src/A.tsx', find: 'before', replace: 'after' });
  assert.match(preview(), /after/);
  assert.equal(db.state.variants[0].build_state, 'built');
  assert.notEqual(db.state.projects[0].updated_at, '2026-01-01T00:00:00Z');
  await call('admin_patch_component_file', { format: 'react_ts_tailwind', path: 'src/A.tsx', find: '</nav>', replace: '' });
  assert.equal(db.state.variants[0].build_state, 'failed');
});

test('every tool declares whether it reads or writes', async () => {
  const list = async (handler) => {
    const res = createMockRes();
    await handler({ method: 'POST', headers: { authorization: 'Bearer k' }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }, res);
    return res.body.result.tools;
  };
  const admin = await list(createAdminHandler({ env: { MCP_ADMIN_TOKEN: 'k' }, getClient: () => createFakeSupabase() }));
  const pub = await list(createPublicHandler({ env: {}, getClient: () => createFakeSupabase(), checkQuota: async () => ({ allowed: true }) }));
  assert.ok(pub.every((tool) => tool.annotations.readOnlyHint === true));
  for (const tool of admin) assert.equal(tool.annotations.readOnlyHint, /^admin_(list|get)_/.test(tool.name), tool.name);
  assert.equal(admin.find((tool) => tool.name === 'admin_delete_component_file').annotations.destructiveHint, true);
});

test('patching keeps $ sequences literal, and omitted dependencies are preserved', async () => {
  const db = createFakeSupabase({
    projects: [{ id: 'p1', slug: 'a', title: 'A', status: 'active', work_type: 'ui_component' }],
    variants: [{ id: 'v1', portfolio_project_id: 'p1', format: 'react_ts_tailwind', dependencies: { react: '18.3.1' } }],
    files: [{ id: 'f1', variant_id: 'v1', path: 'a.ts', source: 'const x = 1;', is_entry: true }],
  });
  const admin = createAdminMcpDispatcher({ getClient: () => db, env: {} });
  const call = (name, args) => admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { slug: 'a', format: 'react_ts_tailwind', ...args } } }, { actor: 't' });
  await call('admin_patch_component_file', { path: 'a.ts', find: '1', replace: "'$$ $& $1'" });
  assert.equal(db.state.files[0].source, "const x = '$$ $& $1';");
  await call('admin_upsert_component_variant', {});
  assert.deepEqual(db.state.variants[0].dependencies, { react: '18.3.1' });
});

test('a failed create does not leave the slug taken', async () => {
  const db = createFakeSupabase();
  const from = db.from.bind(db);
  db.from = (table) => {
    const q = from(table);
    if (table === 'portfolio_component_variants') q.insert = () => ({ select: () => ({ single: async () => ({ data: null, error: new Error('boom') }) }) });
    return q;
  };
  const admin = createAdminMcpDispatcher({ getClient: () => db, env: {} });
  const { body } = await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'admin_create_ui_component', arguments: { title: 'A', slug: 'a', variant: { format: 'html_css_js', files: [{ path: 'index.html', source: 'x', is_entry: true }] } } } }, { actor: 't' });
  assert.equal(body.result.isError, true);
  assert.equal(db.state.projects.length, 0);
});

test('build_component_zip: title is optional and the format can be chosen or automatic', async () => {
  const admin = createAdminMcpDispatcher({ getClient: () => createFakeSupabase(), env: {} });
  const get = async (args) => (await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'build_component_zip', arguments: args } })).body;
  const text = async (args) => (await get(args)).result.messages[0].content.text;
  assert.match(await text({}), /Choose a clear, short title[\s\S]*decide from the component/);
  assert.match(await text({ title: 'X', component_formats: 'Auto' }), /decide from the component/);
  assert.match(await text({ component_formats: 'React + TypeScript + Tailwind' }), /only, in react_ts_tailwind\//);
  assert.match(await text({ component_formats: 'html_css_js' }), /only, in html_css_js\//);
  assert.ok((await get({ component_formats: 'vue' })).error);
  assert.match(await text({ component_formats: 'Both' }), /in react_ts_tailwind\/ and .* in html_css_js\//);
  const defaultPrompt = await text({});
  assert.match(defaultPrompt, /cover\.mp4 \(default\): H\.264, yuv420p, faststart, no audio, 4:3 \(1440x1080\), 5-12 s seamless loop, under 3 MB/);
  assert.match(defaultPrompt, /Do not generate cover\.png/);
  assert.match(defaultPrompt, /explicitly say so/);
});

test('build_component_zip: edit_existing updates a component by slug', async () => {
  const admin = createAdminMcpDispatcher({ getClient: () => createFakeSupabase(), env: {} });
  const get = async (args) => (await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'build_component_zip', arguments: args } })).body;
  const text = async (args) => (await get(args)).result.messages[0].content.text;
  const edit = await text({ edit_existing: 'glow-card' });
  assert.match(edit, /admin_get_ui_component[\s\S]*Keep the current title[\s\S]*keep exactly the formats/);
  assert.match(edit, /ask me before building/);
  assert.doesNotMatch(edit, /Choose a clear, short title/);
  assert.match(await text({ edit_existing: 'glow-card', title: 'New', source: 'rounder' }), /Changes: rounder[\s\S]*Change the title to "New"/);
  assert.match(await text({ edit_existing: '  ' }), /^Build a UI component/);
  assert.ok((await get({ edit_existing: 'Not A Slug' })).error);
});

test('create_component_video_cover prompt validates slug and includes specs', async () => {
  const admin = createAdminMcpDispatcher({ getClient: () => createFakeSupabase(), env: {} });
  const get = async (args) => (await admin.dispatch({ jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: 'create_component_video_cover', arguments: args } })).body;
  assert.ok((await get({ slug: 'Bad Slug' })).error);
  const msg = (await get({ slug: 'glow-card', focus: 'hover ripple' })).result.messages[0].content.text;
  assert.match(msg, /glow-card/);
  assert.match(msg, /hover ripple/);
  assert.match(msg, /1440x1080/);
  assert.match(msg, /yuv420p/);
  assert.match(msg, /faststart/);
  assert.match(msg, /under 3 MB/);
  assert.match(msg, /Do not generate `cover\.png`/);
  assert.match(msg, /Before calling `admin_create_upload`[\s\S]*supabase\.co[\s\S]*save credits/);
});

test('oauth protected resource metadata returns RFC 9728 JSON', () => {
  const handler = createOAuthMetadataHandler({
    env: {
      SITE_URL: 'https://belal-amr.vercel.app/',
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co/',
    },
  });
  const res = createMockRes();
  handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    resource: 'https://belal-amr.vercel.app/api/mcp-admin',
    authorization_servers: ['https://example.supabase.co/auth/v1'],
    scopes_supported: ['openid', 'email', 'profile'],
    bearer_methods_supported: ['header'],
  });
});

test('admin MCP 401 challenge advertises resource_metadata URL and exposes WWW-Authenticate', async () => {
  const handler = createAdminHandler({
    env: { SITE_URL: 'https://belal-amr.vercel.app' },
    getClient: () => createFakeSupabase(),
  });
  const res = createMockRes();
  await handler({ method: 'POST', headers: {}, body: { jsonrpc: '2.0', id: 1, method: 'ping' } }, res);
  assert.equal(res.statusCode, 401);
  assert.match(
    res.headers['www-authenticate'],
    /resource_metadata="https:\/\/belal-amr\.vercel\.app\/\.well-known\/oauth-protected-resource\/api\/mcp-admin"/,
  );
  assert.match(res.headers['access-control-expose-headers'], /WWW-Authenticate/);
});
