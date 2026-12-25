// Public read-only MCP server definition (tools, resources, prompts, instructions).
// Strictly limited to published, non-archived items and is_public = true settings.

import { FORMATS } from "../../public/js/site/component-model.js";
import { itemUrl } from "../../public/js/site/item-path.js";
import { McpToolError, annotate, createMcpDispatcher } from "./mcpProtocol.js";
import {
  COMPONENT_LICENSE,
  getComponent,
  getComponentFile,
  getSiteUrl,
  listComponents,
  loadPublicProfile,
  loadPublishedProjects,
} from "./portfolioData.js";

const VALID_WORK_TYPES = ["website", "app_tool", "graphic_case", "ui_component", "edited_video"];
const VALID_FORMATS = Object.keys(FORMATS);

export function createPublicMcpDispatcher({ getClient, env = process.env }) {
  const instructions = [
    "This is the public read-only MCP server for Belal Amr Mohamed's portfolio and UI Components library.",
    "Use `list_ui_components` first (metadata only) to discover components, then `get_ui_component` or `get_ui_component_file` to inspect source code efficiently.",
    "Use `get_profile` for accurate personal, availability, contact, and background context about Belal. Do not invent facts beyond what the tools return.",
    `All published UI components returned by this server are shared under the ${COMPONENT_LICENSE} license unless noted otherwise.`,
  ].join(" ");

  const tools = [
    {
      definition: {
        name: "list_ui_components",
        description: "Search and list published UI components (metadata only: slug, title, summary, formats, dependencies, file paths, sizes, license, and canonical URL). Use get_ui_component or get_ui_component_file to fetch source code.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Optional search text matching title, slug, summary, category, or dependency name." },
            format: { type: "string", enum: VALID_FORMATS, description: "Optional filter by component format." },
            limit: { type: "integer", minimum: 1, maximum: 50, description: "Maximum number of components to return (default 25)." },
          },
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const client = getClient();
        const items = await listComponents(client, {
          includeDrafts: false,
          query: args.query || "",
          format: args.format || "",
          limit: args.limit || 25,
          env,
        });
        return {
          count: items.length,
          license: COMPONENT_LICENSE,
          components: items,
        };
      },
    },
    {
      definition: {
        name: "get_ui_component",
        description: "Fetch details for a published UI component by slug. Defaults to metadata and file manifest (include_source=false) to save context; set include_source=true (ideally with format) or use get_ui_component_file for large multi-file components.",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string", description: "Component slug (from list_ui_components)." },
            format: { type: "string", enum: VALID_FORMATS, description: "Optional single variant format to return." },
            include_source: { type: "boolean", description: "Include full source code for files (default false)." },
            include_preview: { type: "boolean", description: "Include .preview/index.html HTML if present (default false)." },
          },
          required: ["slug"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const slug = String(args.slug || "").trim().toLowerCase();
        if (!slug) throw new McpToolError("slug is required", "invalid_args");
        if (args.format && !VALID_FORMATS.includes(args.format)) {
          throw new McpToolError(`Invalid format. Use one of: ${VALID_FORMATS.join(", ")}`, "invalid_args");
        }
        const client = getClient();
        const component = await getComponent(client, {
          slug,
          includeDrafts: false,
          includeSource: Boolean(args.include_source),
          includePreview: Boolean(args.include_preview),
          format: args.format || null,
          env,
        });
        if (!component) throw new McpToolError(`Published UI component "${slug}" not found.`, "not_found");
        return component;
      },
    },
    {
      definition: {
        name: "get_ui_component_file",
        description: "Fetch the source code of one specific file from a published UI component variant (or `.preview/index.html` for its preview HTML).",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string", description: "Component slug." },
            format: { type: "string", enum: VALID_FORMATS, description: "Variant format." },
            path: { type: "string", description: "Relative file path from the component manifest (e.g. src/Button.tsx)." },
          },
          required: ["slug", "format", "path"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const slug = String(args.slug || "").trim().toLowerCase();
        const format = String(args.format || "").trim();
        const path = String(args.path || "").trim();
        if (!slug || !format || !path) {
          throw new McpToolError("slug, format, and path are required.", "invalid_args");
        }
        if (!VALID_FORMATS.includes(format)) {
          throw new McpToolError(`Invalid format. Use one of: ${VALID_FORMATS.join(", ")}`, "invalid_args");
        }
        const client = getClient();
        const result = await getComponentFile(client, { slug, format, path, includeDrafts: false, env });
        if (!result) {
          throw new McpToolError(`File "${path}" not found in "${slug}" (${format}).`, "not_found");
        }
        return result;
      },
    },
    {
      definition: {
        name: "get_profile",
        description: "Get public personal context about Belal Amr Mohamed: bio, tagline, availability, contact links, CV link, featured projects, approved testimonials, and recent public videos.",
        inputSchema: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
      handler: async () => {
        const client = getClient();
        return loadPublicProfile(client, env);
      },
    },
    {
      definition: {
        name: "search_portfolio",
        description: "Search published portfolio projects across websites, apps/tools, graphic designs, UI components, and edited videos.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Optional search keyword." },
            work_type: { type: "string", enum: VALID_WORK_TYPES, description: "Optional work type filter." },
            limit: { type: "integer", minimum: 1, maximum: 50, description: "Maximum number of results (default 25)." },
          },
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const client = getClient();
        const siteUrl = getSiteUrl(env);
        const rows = await loadPublishedProjects(client, {
          workType: args.work_type || null,
          limit: 100,
        });
        const q = String(args.query || "").trim().toLowerCase();
        const filtered = rows
          .filter((p) => {
            if (!q) return true;
            return `${p.title} ${p.summary} ${p.category} ${p.slug || ""}`.toLowerCase().includes(q);
          })
          .slice(0, Math.min(Math.max(Number(args.limit) || 25, 1), 50))
          .map((p) => {
            const path = itemUrl(p);
            return {
              title: p.title,
              slug: p.slug,
              work_type: p.work_type,
              category: p.category,
              summary: p.summary,
              featured: p.status === "featured",
              portfolio_url: path ? `${siteUrl}${path}` : null,
              project_url: p.project_url,
              github_url: p.github_url,
              android_url: p.android_url,
              android_lite_url: p.android_lite_url,
              updated_at: p.updated_at,
            };
          });
        return { count: filtered.length, items: filtered };
      },
    },
  ];

  const resources = [
    {
      uri: "belal://profile",
      name: "Belal Amr Mohamed — Public Profile",
      description: "Public bio, availability, contact links, featured work, testimonials, and recent videos.",
      mimeType: "application/json",
    },
    {
      uri: "belal://components",
      name: "Published UI Components Catalog",
      description: "Metadata catalog of all published UI components.",
      mimeType: "application/json",
    },
    {
      uri: "belal://projects",
      name: "Published Portfolio Projects",
      description: "All published, non-archived portfolio projects.",
      mimeType: "application/json",
    },
  ];

  const resourceTemplates = [
    {
      uriTemplate: "belal://components/{slug}",
      name: "UI Component Manifest",
      description: "Metadata, dependencies, and file manifest for a specific published UI component.",
      mimeType: "application/json",
    },
  ];

  async function readResource(uri) {
    const client = getClient();
    const siteUrl = getSiteUrl(env);
    if (uri === "belal://profile") {
      const data = await loadPublicProfile(client, env);
      return { uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) };
    }
    if (uri === "belal://components") {
      const data = await listComponents(client, { includeDrafts: false, limit: 100, env });
      return { uri, mimeType: "application/json", text: JSON.stringify({ license: COMPONENT_LICENSE, components: data }, null, 2) };
    }
    if (uri === "belal://projects") {
      const rows = await loadPublishedProjects(client, { limit: 100 });
      const data = rows.map((p) => ({
        title: p.title,
        slug: p.slug,
        work_type: p.work_type,
        category: p.category,
        summary: p.summary,
        featured: p.status === "featured",
        portfolio_url: itemUrl(p) ? `${siteUrl}${itemUrl(p)}` : null,
        project_url: p.project_url,
        github_url: p.github_url,
      }));
      return { uri, mimeType: "application/json", text: JSON.stringify({ projects: data }, null, 2) };
    }
    const match = /^belal:\/\/components\/([a-z0-9-]+)$/.exec(uri);
    if (match) {
      const data = await getComponent(client, { slug: match[1], includeDrafts: false, includeSource: false, env });
      if (!data) return null;
      return { uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) };
    }
    return null;
  }

  const prompts = [
    {
      definition: {
        name: "use_component",
        description: "Fetch a published UI component from Belal's library and integrate it cleanly into your project.",
        arguments: [
          { name: "slug", description: "Slug of the UI component to use.", required: true },
          { name: "stack", description: "Your target stack/framework (e.g. Next.js + Tailwind, Vite React, plain HTML).", required: false },
        ],
      },
      handler: async (args) => {
        const slug = String(args.slug || "").trim();
        if (!slug) throw new Error("slug is required");
        const stack = args.stack ? `Target stack: ${args.stack}.` : "Inspect my current project stack before writing files.";
        return {
          description: `Integrate the "${slug}" UI component from Belal Amr's portfolio.`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: [
                  `I want to use the "${slug}" UI component from Belal Amr's portfolio.`,
                  `1. Call \`get_ui_component\` with slug="${slug}" to inspect its available formats, dependencies, and file manifest.`,
                  "2. Fetch the source files for the best matching format using `get_ui_component_file` (or `get_ui_component` with `include_source=true` if small).",
                  `3. ${stack}`,
                  "4. Adapt imports, styling tokens, and file paths to fit my codebase cleanly without breaking accessibility or responsiveness.",
                  "5. Summarize the files added, dependencies required, and link back to the component's canonical portfolio URL.",
                ].join("\n"),
              },
            },
          ],
        };
      },
    },
    {
      definition: {
        name: "find_component",
        description: "Find the best matching UI component(s) from Belal's library for a specific interface goal.",
        arguments: [
          { name: "need", description: "What kind of UI component or interaction you are looking for.", required: true },
        ],
      },
      handler: async (args) => {
        const need = String(args.need || "").trim();
        if (!need) throw new Error("need is required");
        return {
          description: `Search Belal's UI components for: ${need}`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Call \`list_ui_components\` to browse Belal Amr's published UI components and recommend the best match(es) for: "${need}". Include each component's slug, supported formats, dependencies, file count, and portfolio URL. If nothing matches closely, say so honestly.`,
              },
            },
          ],
        };
      },
    },
    {
      definition: {
        name: "about_belal",
        description: "Get accurate context about Belal Amr Mohamed, his work, availability, and contact links.",
        arguments: [
          { name: "question", description: "Optional specific question about Belal.", required: false },
        ],
      },
      handler: async (args) => {
        const question = String(args.question || "").trim();
        return {
          description: "Answer using Belal's published portfolio profile.",
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: question
                  ? `Call \`get_profile\` (and \`search_portfolio\` if needed) to answer this accurately using only published data: ${question}`
                  : "Call `get_profile` and give a clear, concise overview of Belal Amr Mohamed, his featured work, current availability, and contact links.",
              },
            },
          ],
        };
      },
    },
  ];

  return createMcpDispatcher({
    name: "belal-portfolio-public",
    version: "1.1.0",
    instructions,
    tools: annotate(tools, { readOnly: tools.map((tool) => tool.definition.name) }),
    resources,
    resourceTemplates,
    prompts,
    readResource,
  });
}
