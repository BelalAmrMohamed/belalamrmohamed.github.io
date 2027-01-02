// =============================================================================
// api/oauth-protected-resource.js
//   GET /.well-known/oauth-protected-resource
//   GET /.well-known/oauth-protected-resource/api/mcp-admin
//
// RFC 9728 OAuth 2.0 Protected Resource Metadata for /api/mcp-admin.
// Points OAuth 2.1 MCP clients (e.g. ChatGPT, Claude) to Supabase Auth as the
// Authorization Server so they can complete PKCE + DCR automatically.
// =============================================================================

const DEFAULT_SITE_URL = "https://belal-amr.vercel.app";

export function createHandler({ env = process.env } = {}) {
  return function handler(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
    res.setHeader("Cache-Control", "public, max-age=300");

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    if (req.method !== "GET") {
      res.setHeader("Allow", "GET, OPTIONS");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const siteUrl = (env.SITE_URL || env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL)
      .trim()
      .replace(/\/+$/, "");
    const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "")
      .trim()
      .replace(/\/+$/, "");

    if (!supabaseUrl) {
      return res.status(500).json({ error: "NEXT_PUBLIC_SUPABASE_URL is not configured." });
    }

    return res.status(200).json({
      resource: `${siteUrl}/api/mcp-admin`,
      authorization_servers: [`${supabaseUrl}/auth/v1`],
      scopes_supported: ["openid", "email", "profile"],
      bearer_methods_supported: ["header"],
    });
  };
}

export default createHandler();
