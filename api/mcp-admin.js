// =============================================================================
// api/mcp-admin.js
//   POST /api/mcp-admin    Authenticated admin stateless Streamable HTTP MCP.
//
// Authentication (Authorization: Bearer <token>):
//   1. Revocable DB token created in the Admin Dashboard (hashed SHA-256 in
//      private.mcp_admin_tokens, checked via mcp_verify_admin_token RPC).
//   2. Optional Supabase admin JWT (verified via portfolio_admin_status RPC).
//   3. Optional MCP_ADMIN_TOKEN server env secret (constant-time comparison).
//
// Never accepts SUPABASE_SERVICE_ROLE_KEY as a client token.
// =============================================================================

import { timingSafeEqual } from "node:crypto";
import { createMcpHttpHandler } from "./_lib/mcpProtocol.js";
import { createAdminMcpDispatcher } from "./_lib/mcpAdmin.js";
import {
  DEFAULT_ALLOWED_ORIGINS,
  getServiceSupabaseClient,
  getSiteUrl,
  hashToken,
} from "./_lib/portfolioData.js";

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

async function verifySupabaseAdminJwt(env, token, fetchImpl) {
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const pubKey = (env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!supabaseUrl || !pubKey) return null;
  const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/portfolio_admin_status`, {
    method: "POST",
    headers: {
      apikey: pubKey,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: "{}",
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data?.[0]?.is_admin) return null;
  return {
    actor: data[0].email ? `mcp:${data[0].email}` : "mcp:admin-jwt",
    authType: "supabase_jwt",
  };
}

export function createHandler({
  env = process.env,
  fetchImpl = fetch,
  getClient = () => getServiceSupabaseClient(env),
} = {}) {
  const dispatcher = createAdminMcpDispatcher({ getClient, env, fetchImpl });
  const allowedOrigins = (env.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGINS.join(","))
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const siteUrl = getSiteUrl(env).replace(/\/+$/, "");
  const bearerChallenge = `Bearer realm="belal-mcp-admin", resource_metadata="${siteUrl}/.well-known/oauth-protected-resource/api/mcp-admin"`;

  return createMcpHttpHandler({
    dispatcher,
    allowedOrigins,
    authorize: async (req) => {
      const match = /^Bearer\s+(.+)$/i.exec(req.headers?.authorization || "");
      const token = match?.[1]?.trim() || "";
      if (!token) {
        return {
          ok: false,
          status: 401,
          challenge: bearerChallenge,
          error: "Missing Authorization: Bearer <token> header.",
        };
      }

      // Never allow passing the Supabase service role key directly.
      const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
      if (serviceKey && safeEqual(token, serviceKey)) {
        return {
          ok: false,
          status: 403,
          error: "Service role key is not accepted. Use an MCP admin token from the dashboard.",
        };
      }

      // 1. Optional env-configured static token.
      const envToken = (env.MCP_ADMIN_TOKEN || "").trim();
      if (envToken && safeEqual(token, envToken)) {
        return { ok: true, context: { actor: "mcp:env-token", authType: "env_token" } };
      }

      // 2. DB-managed revocable MCP token (bam_mcp_...).
      if (token.startsWith("bam_mcp_")) {
        try {
          const { data, error } = await getClient().rpc("mcp_verify_admin_token", {
            p_token_hash: hashToken(token),
          });
          if (!error && Array.isArray(data) && data.length > 0) {
            const row = data[0];
            return {
              ok: true,
              context: {
                actor: `mcp:${row.label}`,
                tokenId: row.token_id,
                createdBy: row.created_by,
                authType: "mcp_token",
              },
            };
          }
        } catch (err) {
          console.error("[api/mcp-admin] token check error", err?.message || err);
        }
        return {
          ok: false,
          status: 401,
          challenge: bearerChallenge,
          error: "Invalid, expired, or revoked MCP admin token.",
        };
      }

      // 3. Supabase signed-in admin JWT fallback.
      const jwtAuth = await verifySupabaseAdminJwt(env, token, fetchImpl);
      if (jwtAuth) {
        return { ok: true, context: jwtAuth };
      }

      return {
        ok: false,
        status: 401,
        challenge: bearerChallenge,
        error: "Invalid or unauthorized bearer token.",
      };
    },
  });
}

export default createHandler();
