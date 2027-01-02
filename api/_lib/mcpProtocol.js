// Pure stateless MCP Streamable HTTP (JSON-RPC 2.0) server helper.
// Works cleanly on Vercel serverless functions (no SSE state required).
// Supports protocol versions 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05.

export const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];
export const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

const JSON_RPC_VERSION = "2.0";

export class McpToolError extends Error {
  constructor(message, code = "tool_error") {
    super(message);
    this.name = "McpToolError";
    this.code = code;
  }
}

function rpcResult(id, result) {
  return { jsonrpc: JSON_RPC_VERSION, id, result };
}

function rpcError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: JSON_RPC_VERSION, id: id ?? null, error };
}

// Hints clients use to group tools (read-only, writes, destructive) and to decide when to ask first.
export function annotate(tools, { readOnly = [], destructive = [], additive = [], external = [] }) {
  return tools.map((tool) => {
    const { name } = tool.definition;
    const isRead = readOnly.includes(name);
    const title = name.replace(/^admin_/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()).replace(/\bui\b/i, "UI");
    const annotations = {
      title,
      readOnlyHint: isRead,
      ...(isRead ? {} : { destructiveHint: destructive.includes(name), idempotentHint: !additive.includes(name) }),
      openWorldHint: external.includes(name),
    };
    return { ...tool, definition: { ...tool.definition, title, annotations } };
  });
}

export function textContent(data) {
  return {
    content: [
      {
        type: "text",
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function negotiateProtocolVersion(requested) {
  if (typeof requested === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

export function createMcpDispatcher({
  name,
  version,
  instructions,
  tools = [],
  resources = [],
  resourceTemplates = [],
  prompts = [],
  readResource,
  getPrompt,
}) {
  const toolMap = new Map(tools.map((t) => [t.definition.name, t]));
  const promptMap = new Map(prompts.map((p) => [p.definition.name, p]));

  async function handleSingle(msg, context) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== JSON_RPC_VERSION || typeof msg.method !== "string") {
      return rpcError(msg?.id, -32600, "Invalid Request");
    }

    const isNotification = msg.id === undefined || msg.id === null;
    const params = msg.params && typeof msg.params === "object" ? msg.params : {};

    switch (msg.method) {
      case "initialize": {
        const result = {
          protocolVersion: negotiateProtocolVersion(params.protocolVersion),
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: { name, version },
          ...(instructions ? { instructions } : {}),
        };
        return isNotification ? null : rpcResult(msg.id, result);
      }

      case "notifications/initialized":
      case "notifications/cancelled":
      case "notifications/roots/list_changed":
        return null;

      case "ping":
        return isNotification ? null : rpcResult(msg.id, {});

      case "tools/list":
        return rpcResult(msg.id, {
          tools: tools.map((t) => t.definition),
        });

      case "tools/call": {
        const toolName = params.name;
        const tool = toolMap.get(toolName);
        if (!tool) {
          return rpcError(msg.id, -32602, `Unknown tool: ${String(toolName || "")}`);
        }
        const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
        try {
          const output = await tool.handler(args, context);
          if (output && Array.isArray(output.content)) {
            return rpcResult(msg.id, output);
          }
          return rpcResult(msg.id, textContent(output));
        } catch (err) {
          if (err instanceof McpToolError) {
            return rpcResult(msg.id, {
              ...textContent({ error: err.message, code: err.code }),
              isError: true,
            });
          }
          console.error(`[mcp:${name}] tool ${toolName} failed`, err);
          return rpcResult(msg.id, {
            ...textContent({ error: err?.message || "Internal tool error" }),
            isError: true,
          });
        }
      }

      case "resources/list":
        return rpcResult(msg.id, { resources });

      case "resources/templates/list":
        return rpcResult(msg.id, { resourceTemplates });

      case "resources/read": {
        const uri = params.uri;
        if (typeof uri !== "string" || !uri) {
          return rpcError(msg.id, -32602, "Missing resource uri");
        }
        if (!readResource) {
          return rpcError(msg.id, -32002, `Resource not found: ${uri}`);
        }
        try {
          const contents = await readResource(uri, context);
          if (!contents) {
            return rpcError(msg.id, -32002, `Resource not found: ${uri}`);
          }
          return rpcResult(msg.id, { contents: Array.isArray(contents) ? contents : [contents] });
        } catch (err) {
          console.error(`[mcp:${name}] resource ${uri} failed`, err);
          return rpcError(msg.id, -32603, err?.message || "Failed to read resource");
        }
      }

      case "prompts/list":
        return rpcResult(msg.id, {
          prompts: prompts.map((p) => p.definition),
        });

      case "prompts/get": {
        const promptName = params.name;
        const prompt = promptMap.get(promptName);
        if (!prompt) {
          return rpcError(msg.id, -32602, `Unknown prompt: ${String(promptName || "")}`);
        }
        const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
        try {
          const result = getPrompt
            ? await getPrompt(promptName, args, context)
            : await prompt.handler(args, context);
          return rpcResult(msg.id, result);
        } catch (err) {
          return rpcError(msg.id, -32602, err?.message || "Invalid prompt arguments");
        }
      }

      default:
        return isNotification ? null : rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
    }
  }

  return {
    async dispatch(payload, context = {}) {
      if (Array.isArray(payload)) {
        if (!payload.length) return { status: 400, body: rpcError(null, -32600, "Empty batch") };
        const responses = [];
        for (const item of payload) {
          const out = await handleSingle(item, context);
          if (out !== null) responses.push(out);
        }
        if (!responses.length) return { status: 202, body: null };
        return { status: 200, body: responses };
      }

      const out = await handleSingle(payload, context);
      if (out === null) return { status: 202, body: null };
      return { status: 200, body: out };
    },
  };
}

export async function parseJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body);
  // Fallback stream reader for runtimes that don't pre-parse JSON.
  if (typeof req[Symbol.asyncIterator] === "function") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    if (!raw) return null;
    return JSON.parse(raw);
  }
  return null;
}

export function applyMcpCors(req, res, { allowAnyOrigin = false, allowedOrigins = [] } = {}) {
  const origin = req.headers?.origin;
  const allowHeaders = "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version";

  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", allowHeaders);
  res.setHeader("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Vary", "Origin");

  if (!origin) return true; // Non-browser MCP clients (Claude Desktop, Claude Code, curl, etc.)
  if (allowAnyOrigin) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return true;
  }
  if (allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    return true;
  }
  return false;
}

export function createMcpHttpHandler({
  dispatcher,
  allowAnyOrigin = false,
  allowedOrigins = [],
  authorize,
  rateLimit,
}) {
  return async function handler(req, res) {
    res.setHeader("cache-control", "no-store");

    if (!applyMcpCors(req, res, { allowAnyOrigin, allowedOrigins })) {
      return res.status(403).json(rpcError(null, -32000, "Origin is not allowed"));
    }

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    if (req.method !== "POST") {
      res.setHeader("allow", "POST, OPTIONS");
      return res.status(405).json(rpcError(null, -32000, "Method not allowed. Use POST for stateless Streamable HTTP MCP."));
    }

    let authContext = {};
    if (authorize) {
      const authResult = await authorize(req);
      if (!authResult?.ok) {
        if (authResult?.challenge) res.setHeader("WWW-Authenticate", authResult.challenge);
        return res.status(authResult?.status || 401).json(
          rpcError(null, -32001, authResult?.error || "Unauthorized"),
        );
      }
      authContext = authResult.context || {};
    }

    if (rateLimit) {
      const rl = await rateLimit(req, authContext);
      if (!rl?.ok) {
        if (rl?.retryAfter) res.setHeader("Retry-After", String(rl.retryAfter));
        return res.status(rl?.status || 429).json(
          rpcError(null, -32002, rl?.error || "Rate limit exceeded"),
        );
      }
    }

    let payload;
    try {
      payload = await parseJsonBody(req);
    } catch {
      return res.status(400).json(rpcError(null, -32700, "Parse error: invalid JSON body"));
    }
    if (!payload) {
      return res.status(400).json(rpcError(null, -32600, "Invalid Request: empty body"));
    }

    const { status, body } = await dispatcher.dispatch(payload, authContext);
    if (status === 202) {
      return res.status(202).end();
    }
    res.setHeader("content-type", "application/json; charset=utf-8");
    return res.status(status).json(body);
  };
}
