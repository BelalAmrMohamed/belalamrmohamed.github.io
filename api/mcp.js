// =============================================================================
// api/mcp.js
//   POST /api/mcp    Public read-only stateless Streamable HTTP MCP server.
//
// Exposes published UI components, public portfolio profile/projects, resources,
// and ready-to-use prompts for all users connecting Claude or any MCP client.
// Strictly read-only, rate-limited per IP per UTC day, and never exposes drafts,
// archived items, or private settings (e.g. ai_extra_instructions).
// =============================================================================

import { createMcpHttpHandler } from "./_lib/mcpProtocol.js";
import { createPublicMcpDispatcher } from "./_lib/mcpPublic.js";
import {
  MCP_PUBLIC_IP_DAILY_LIMIT,
  checkPublicMcpQuota,
  getRequestIp,
  getServiceSupabaseClient,
} from "./_lib/portfolioData.js";

export function createHandler({
  env = process.env,
  getClient = () => getServiceSupabaseClient(env),
  checkQuota = checkPublicMcpQuota,
} = {}) {
  const dispatcher = createPublicMcpDispatcher({ getClient, env });

  return createMcpHttpHandler({
    dispatcher,
    allowAnyOrigin: true,
    rateLimit: async (req) => {
      const limit = Math.max(1, Number(env.MCP_PUBLIC_IP_DAILY_LIMIT) || MCP_PUBLIC_IP_DAILY_LIMIT);
      try {
        const ip = getRequestIp(req);
        const result = await checkQuota(getClient(), ip, env, limit);
        if (!result.allowed) {
          return {
            ok: false,
            status: 429,
            error: `Daily public MCP request limit reached (${result.limit}/day). Try again tomorrow.`,
            retryAfter: 3600,
          };
        }
        return { ok: true };
      } catch (err) {
        console.error("[api/mcp] quota verification failed", err?.message || err);
        return {
          ok: false,
          status: 503,
          error: "Public MCP service is temporarily unavailable.",
        };
      }
    },
  });
}

export default createHandler();
