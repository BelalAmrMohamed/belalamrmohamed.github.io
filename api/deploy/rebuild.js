// =============================================================================
// api/deploy/rebuild.js
//   POST /api/deploy/rebuild   admin only (Authorization: Bearer <Supabase user JWT>)
//
// Triggers a Vercel deploy hook (if VERCEL_DEPLOY_HOOK_URL is configured) so
// static work detail pages rebuild after admin edits. Never exposes the hook URL.
// Server-only env: VERCEL_DEPLOY_HOOK_URL, NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_PUBLISHABLE_KEY.
// =============================================================================

export async function isAdmin(env, token, fetchImpl) {
  if (!token || !env.SUPABASE_PUBLISHABLE_KEY || !env.NEXT_PUBLIC_SUPABASE_URL) return false;
  const res = await fetchImpl(`${env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/portfolio_admin_status`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: '{}',
  }).catch(() => null);
  if (!res || !res.ok) return false;
  const data = await res.json().catch(() => null);
  return Boolean(data?.[0]?.is_admin);
}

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
    if (!(await isAdmin(env, token, fetchImpl))) {
      return send(401, { error: 'unauthorized' });
    }

    const hookUrl = (env.VERCEL_DEPLOY_HOOK_URL || '').trim();
    if (!hookUrl) {
      return send(200, { ok: true, skipped: true, reason: 'deploy_hook_not_configured' });
    }

    try {
      const hookRes = await fetchImpl(hookUrl, { method: 'POST' });
      if (!hookRes.ok) {
        return send(502, { error: 'deploy_hook_failed', status: hookRes.status });
      }
      return send(200, { ok: true, triggered: true });
    } catch {
      return send(502, { error: 'deploy_hook_unreachable' });
    }
  };
}

export default createHandler();
