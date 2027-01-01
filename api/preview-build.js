// POST /api/preview-build   admin only (Authorization: Bearer <Supabase user JWT>)
// Builds a component preview from its source files, for the dashboard. Reads and writes no database.
import { isAdmin } from './deploy/rebuild.js';
import { buildPreview } from './_lib/previewBuild.js';
import { FORMATS, blockedScriptSources, validateVariantDraft } from '../public/js/site/component-model.js';

export function createHandler({ env = process.env, fetchImpl = fetch } = {}) {
  return async function handler(req, res) {
    const send = (status, body) => {
      res.status(status).setHeader('cache-control', 'no-store');
      res.json(body);
    };
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return send(405, { error: 'method_not_allowed' });
    }
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
    if (!(await isAdmin(env, token, fetchImpl))) return send(401, { error: 'unauthorized' });

    const { format, files, demo, body_class: bodyClass } = req.body || {};
    if (!Object.hasOwn(FORMATS, format) || !Array.isArray(files)) return send(400, { error: 'format and files are required.' });
    const errors = validateVariantDraft({ preview: '', depsText: '', files });
    if (errors.length) return send(400, { error: errors.join(' ') });
    try {
      const html = await buildPreview(format, files, { demo, body_class: bodyClass });
      const blocked = blockedScriptSources(html);
      if (blocked.length) return send(422, { error: `Preview loads blocked scripts: ${blocked.join(', ')}` });
      return send(200, { html });
    } catch (e) {
      return send(422, { error: e.message });
    }
  };
}

export default createHandler();
