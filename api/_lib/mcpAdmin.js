// Admin MCP server definition (authenticated, audited, file-level multi-file editing).
// Reuses validation rules from public/js/site/component-model.js and item-path.js.

import {
  ALLOWED_DEPENDENCIES,
  FORMATS,
  MAX_FILES,
  MAX_SOURCE_CHARS,
  MAX_PREVIEW_CHARS,
  PREVIEW_CSP,
  PREVIEW_FILE,
  blockedScriptSources,
  formatDependencies,
  parseDependencies,
  validateFilePath,
  validateVariantDraft,
} from "../../public/js/site/component-model.js";
import { isValidSlug, itemUrl } from "../../public/js/site/item-path.js";
import { McpToolError, annotate, createMcpDispatcher } from "./mcpProtocol.js";
import { buildPreview, generatedPreviewOptions, isGeneratedPreview } from "./previewBuild.js";
import {
  getComponent,
  getComponentFile,
  getSiteUrl,
  listComponents,
  loadPublicProfile,
  triggerDeployRebuild,
  writeMcpAudit,
} from "./portfolioData.js";
import { WORK_TOOL_HINTS, createWorkTools } from "./mcpWorks.js";

const VALID_FORMATS = Object.keys(FORMATS);
const VALID_STATUSES = ["active", "featured", "archived"];

function normalizeDeps(input) {
  if (input === undefined || input === null) return { ok: true, value: {} };
  if (typeof input === "string") return parseDependencies(input);
  if (typeof input === "object" && !Array.isArray(input)) {
    const entries = Object.entries(input);
    const asText = entries.map(([k, v]) => `${k}@${v}`).join(", ");
    return parseDependencies(asText);
  }
  return { ok: false, error: "dependencies must be an object ({ react: '18.3.1' }) or string ('react@18.3.1, tailwindcss@3.4.17')." };
}

function assertValidUrl(value, fieldName) {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value).trim();
  if (s.length > 500 || !/^https?:\/\//i.test(s)) {
    throw new McpToolError(`${fieldName} must be an http(s) URL up to 500 characters.`, "invalid_args");
  }
  return s;
}

function assertTimestampMatch(current, expected, label) {
  if (!expected) return;
  const a = new Date(current).getTime();
  const b = new Date(expected).getTime();
  if (!Number.isFinite(b) || Math.abs(a - b) > 1000) {
    throw new McpToolError(
      `Conflict: ${label} was modified since ${expected} (current updated_at: ${current}). Re-read before editing.`,
      "conflict",
    );
  }
}

async function resolveProject(client, { id, slug }) {
  if (!id && !slug) throw new McpToolError("Provide either id or slug.", "invalid_args");
  let req = client
    .from("portfolio_projects")
    .select("id, title, slug, summary, category, status, is_published, work_type, project_url, github_url, updated_at")
    .eq("work_type", "ui_component");
  if (id) req = req.eq("id", id);
  else req = req.eq("slug", String(slug).trim().toLowerCase());
  const { data, error } = await req.maybeSingle();
  if (error) throw error;
  if (!data) throw new McpToolError(`UI component not found (${id || slug}).`, "not_found");
  return data;
}

async function resolveVariant(client, projectId, format) {
  if (!VALID_FORMATS.includes(format)) {
    throw new McpToolError(`Invalid format "${format}". Use one of: ${VALID_FORMATS.join(", ")}`, "invalid_args");
  }
  const { data, error } = await client
    .from("portfolio_component_variants")
    .select("id, portfolio_project_id, format, entry_file, dependencies, build_state, updated_at")
    .eq("portfolio_project_id", projectId)
    .eq("format", format)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

async function loadVariantFiles(client, variantId) {
  const { data, error } = await client
    .from("portfolio_component_files")
    .select("id, path, source, is_entry, sort_order, updated_at")
    .eq("variant_id", variantId);
  if (error) throw error;
  return data || [];
}

// A project's updated_at should move when its variants or files change, not only its own columns.
async function touchProject(client, projectId) {
  const { error } = await client
    .from("portfolio_projects")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (error) throw error;
}

function assertPreviewScripts(html) {
  const blocked = blockedScriptSources(html);
  if (blocked.length) {
    throw new McpToolError(`Preview loads scripts the site's CSP blocks: ${blocked.join(", ")}. Use https://cdn.jsdelivr.net/npm/... instead.`, "validation_error");
  }
}

async function savePreview(client, variantId, html) {
  const { data: existing } = await client
    .from("portfolio_component_files")
    .select("id")
    .eq("variant_id", variantId)
    .eq("path", PREVIEW_FILE)
    .maybeSingle();
  const row = { source: html, is_entry: false, sort_order: -1 };
  const { error } = existing
    ? await client.from("portfolio_component_files").update(row).eq("id", existing.id)
    : await client.from("portfolio_component_files").insert({ variant_id: variantId, path: PREVIEW_FILE, ...row });
  if (error) throw error;
  return Boolean(existing);
}

// Rebuilds a generated preview after its sources change (HTML gets one when it has none). Hand-written previews are left alone.
async function syncVariantMeta(client, variant, { rebuildPreview = true } = {}) {
  const files = await loadVariantFiles(client, variant.id);
  const srcFiles = files.filter((f) => f.path !== PREVIEW_FILE);
  const preview = files.find((f) => f.path === PREVIEW_FILE && String(f.source || "").trim());
  const entry = srcFiles.find((f) => f.is_entry) || null;
  // "built" means there is nothing left to compile (HTML) or the preview was generated from these sources (React).
  let buildState = variant.format === "html_css_js" ? "built" : "none";
  let buildError = null;
  const missingHtml = !preview && variant.format === "html_css_js" && srcFiles.length > 0;
  if (missingHtml || (preview && isGeneratedPreview(preview.source))) {
    buildState = "built";
    if (rebuildPreview) {
      try {
        const html = await buildPreview(variant.format, srcFiles, generatedPreviewOptions(preview?.source) || {});
        assertPreviewScripts(html);
        await savePreview(client, variant.id, html);
      } catch (err) {
        buildState = "failed";
        buildError = err.message;
      }
    }
  }

  const { error } = await client
    .from("portfolio_component_variants")
    .update({
      entry_file: entry ? entry.path : null,
      build_state: buildState,
    })
    .eq("id", variant.id);
  if (error) throw error;
  await touchProject(client, variant.portfolio_project_id);
  return {
    entry_file: entry ? entry.path : null,
    build_state: buildState,
    file_count: srcFiles.length,
    ...(buildError ? { build_error: buildError } : {}),
  };
}

export function createAdminMcpDispatcher({ getClient, env = process.env, fetchImpl = fetch }) {
  const instructions = [
    "This is the authenticated ADMIN MCP server for Belal Amr Mohamed's portfolio (all work types).",
    "Websites, apps, graphic cases and videos use admin_save_work and the asset tools. For video assets: `role: \"edited_video\"` is a full MP4 (max 50 MB, stored under `videos/<id>/`), while `role: \"cover\"` with `media_kind: \"video\"` is a looping MP4/WebM cover (stored under `covers/<id>/`, 4:3 recommended) that uses an optional image cover as its poster; GIF covers stay animated. Dashboard editor cover videos allow MP4/WebM up to 15 MB. Component ZIP uploads default to `cover.mp4` (H.264, yuv420p, faststart, no audio, 4:3 at 1440x1080, 5-12 s seamless loop, under 3 MB) with a required `cover.png` poster frame (4:3); older image-only ZIPs are still accepted. When asked to build a new component, deliver it as a ZIP file (see the build_component_zip prompt) that the owner uploads in the dashboard; use MCP to edit components and add small ones. Component code lives only in the database.",
    "Prefer file-level tools (`admin_upsert_component_file`, `admin_patch_component_file`, `admin_set_component_preview`) when adding or editing multi-file components instead of rewriting everything at once.",
    "New components default to draft (`is_published: false`). Validate preview HTML against the sandboxed CSP before calling `admin_set_component_published`.",
    `Allowed dependency allowlist (exact x.y.z versions): ${ALLOWED_DEPENDENCIES.join(", ")}.`,
    "All admin writes are logged to the portfolio audit log. Hard-delete is intentionally disabled; use `admin_archive_ui_component` to retire a component.",
  ].join(" ");

  const tools = [
    {
      definition: {
        name: "admin_list_ui_components",
        description: "List all UI components including drafts and archived items (metadata only: no source code).",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            limit: { type: "integer", minimum: 1, maximum: 100 },
          },
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const items = await listComponents(getClient(), {
          includeDrafts: true,
          query: args.query || "",
          format: args.format || "",
          limit: args.limit || 50,
          env,
        });
        return { count: items.length, components: items };
      },
    },
    {
      definition: {
        name: "admin_get_ui_component",
        description: "Get any UI component (including drafts/archived) by id or slug. Defaults to metadata + file manifest.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            include_source: { type: "boolean" },
            include_preview: { type: "boolean" },
          },
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        const component = await getComponent(getClient(), {
          id: args.id || null,
          slug: args.slug || null,
          includeDrafts: true,
          includeSource: Boolean(args.include_source),
          includePreview: Boolean(args.include_preview),
          format: args.format || null,
          env,
        });
        if (!component) throw new McpToolError("UI component not found.", "not_found");
        return component;
      },
    },
    {
      definition: {
        name: "admin_get_ui_component_file",
        description: "Read one source file (or `.preview/index.html`, or the `demo.tsx` behind a generated React preview) from any UI component, including drafts.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            path: { type: "string" },
          },
          required: ["format", "path"],
          additionalProperties: false,
        },
      },
      handler: async (args) => {
        if (!args.id && !args.slug) throw new McpToolError("Provide either id or slug.", "invalid_args");
        const path = String(args.path || "").trim();
        const read = (filePath) => getComponentFile(getClient(), {
          id: args.id || null,
          slug: args.slug || null,
          format: args.format,
          path: filePath,
          includeDrafts: true,
          env,
        });
        let result = await read(path);
        if (!result && path === "demo.tsx") {
          // Not a stored file: the generated preview remembers it.
          const preview = await read(PREVIEW_FILE);
          const demo = generatedPreviewOptions(preview?.source)?.demo;
          if (demo) result = { ...preview, file: { ...preview.file, path, source: demo, language: "TSX", chars: demo.length } };
        }
        if (!result) throw new McpToolError(`File "${args.path}" not found.`, "not_found");
        return result;
      },
    },
    {
      definition: {
        name: "admin_create_ui_component",
        description: "Create a new UI component as a DRAFT (`is_published: false`). Optionally include an initial variant with files and preview HTML. For very large multi-file components, create the draft first and add files one by one with `admin_upsert_component_file`.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Display title." },
            slug: { type: "string", description: "Lowercase hyphenated slug (e.g. magnetic-button)." },
            summary: { type: "string", description: "Short description of the component." },
            category: { type: "string", description: "Optional category label (default 'UI Component')." },
            project_url: { type: "string" },
            github_url: { type: "string" },
            variant: {
              type: "object",
              properties: {
                format: { type: "string", enum: VALID_FORMATS },
                dependencies: {
                  description: `Object or comma-separated name@x.y.z string. Allowed: ${ALLOWED_DEPENDENCIES.join(", ")}.`,
                },
                files: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      path: { type: "string" },
                      source: { type: "string" },
                      is_entry: { type: "boolean" },
                      sort_order: { type: "integer" },
                    },
                    required: ["path", "source"],
                    additionalProperties: false,
                  },
                },
                preview_html: { type: "string", description: "Optional standalone HTML stored at .preview/index.html." },
              },
              required: ["format", "files"],
              additionalProperties: false,
            },
          },
          required: ["title", "slug"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const title = String(args.title || "").trim();
        const slug = String(args.slug || "").trim().toLowerCase();
        const summary = String(args.summary || "").trim();
        const category = String(args.category || "UI Component").trim() || "UI Component";
        if (!title || title.length > 200) throw new McpToolError("title is required (1..200 chars).", "invalid_args");
        if (!isValidSlug(slug)) throw new McpToolError("slug must match ^[a-z0-9]+(-[a-z0-9]+)*$ (max 80 chars).", "invalid_args");

        const projectUrl = assertValidUrl(args.project_url, "project_url");
        const githubUrl = assertValidUrl(args.github_url, "github_url");

        let validatedVariant = null;
        if (args.variant) {
          const v = args.variant;
          if (!VALID_FORMATS.includes(v.format)) {
            throw new McpToolError(`Invalid format. Use one of: ${VALID_FORMATS.join(", ")}`, "invalid_args");
          }
          const deps = normalizeDeps(v.dependencies);
          if (!deps.ok) throw new McpToolError(deps.error, "invalid_args");
          const files = Array.isArray(v.files) ? v.files.map((f, idx) => ({
            path: String(f.path || "").trim(),
            source: String(f.source ?? ""),
            is_entry: Boolean(f.is_entry),
            sort_order: Number.isFinite(f.sort_order) ? f.sort_order : idx,
          })) : [];
          const errs = validateVariantDraft({ preview: "", depsText: formatDependencies(deps.value), files });
          if (errs.length) throw new McpToolError(`Validation failed: ${errs.join(" ")}`, "validation_error");
          const previewHtml = v.preview_html !== undefined ? String(v.preview_html) : null;
          if (previewHtml !== null && previewHtml.length > MAX_PREVIEW_CHARS) {
            throw new McpToolError(`preview_html exceeds ${MAX_PREVIEW_CHARS} characters.`, "validation_error");
          }
          if (previewHtml !== null) assertPreviewScripts(previewHtml);
          validatedVariant = { format: v.format, dependencies: deps.value, files, previewHtml };
        }

        const { data: existingSlug } = await client
          .from("portfolio_projects")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (existingSlug) throw new McpToolError(`Slug "${slug}" is already in use.`, "conflict");

        const { data: project, error: projErr } = await client
          .from("portfolio_projects")
          .insert({
            title,
            slug,
            summary,
            category,
            work_type: "ui_component",
            status: "active",
            is_published: false,
            project_url: projectUrl,
            github_url: githubUrl,
          })
          .select("id, title, slug, status, is_published, updated_at")
          .single();
        if (projErr) throw projErr;

        let createdVariant = null;
        // A half-created component would keep the slug taken, so remove it if the variant or files fail.
        try {
        if (validatedVariant) {
          const entry = validatedVariant.files.find((f) => f.is_entry);
          const buildState = validatedVariant.format === "html_css_js" ? "built" : "none";
          const { data: varRow, error: varErr } = await client
            .from("portfolio_component_variants")
            .insert({
              portfolio_project_id: project.id,
              format: validatedVariant.format,
              entry_file: entry.path,
              dependencies: validatedVariant.dependencies,
              build_state: buildState,
              sort_order: validatedVariant.format === "react_ts_tailwind" ? 0 : 1,
            })
            .select("id, portfolio_project_id, format, entry_file, build_state")
            .single();
          if (varErr) throw varErr;

          const fileRows = validatedVariant.files.map((f) => ({
            variant_id: varRow.id,
            path: f.path,
            source: f.source,
            is_entry: f.is_entry,
            sort_order: f.sort_order,
          }));
          if (validatedVariant.previewHtml !== null) {
            fileRows.push({
              variant_id: varRow.id,
              path: PREVIEW_FILE,
              source: validatedVariant.previewHtml,
              is_entry: false,
              sort_order: -1,
            });
          }
          const { error: fileErr } = await client.from("portfolio_component_files").insert(fileRows);
          if (fileErr) throw fileErr;
          createdVariant = { ...varRow, file_count: validatedVariant.files.length, has_preview: Boolean(validatedVariant.previewHtml?.trim()) };
          if (validatedVariant.format === "html_css_js" && !createdVariant.has_preview) {
            const meta = await syncVariantMeta(client, varRow);
            createdVariant = { ...createdVariant, ...meta, has_preview: !meta.build_error };
          }
        }
        } catch (err) {
          await client.from("portfolio_projects").delete().eq("id", project.id);
          throw err;
        }

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "insert",
          entity: "component",
          entityId: project.id,
          entityLabel: project.title,
          changes: { slug, status: "active", is_published: false, variant: createdVariant },
        });

        return {
          created: true,
          component: project,
          url: itemUrl({ work_type: "ui_component", slug: project.slug })
            ? `${getSiteUrl(env)}${itemUrl({ work_type: "ui_component", slug: project.slug })}`
            : null,
          variant: createdVariant,
        };
      },
    },
    {
      definition: {
        name: "admin_update_ui_component",
        description: "Update metadata of an existing UI component. Use `admin_set_component_published` to publish/unpublish and `admin_archive_ui_component` to archive.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            expected_updated_at: { type: "string", description: "Optional ISO timestamp for optimistic concurrency check." },
            title: { type: "string" },
            new_slug: { type: "string" },
            summary: { type: "string" },
            category: { type: "string" },
            project_url: { type: ["string", "null"] },
            github_url: { type: ["string", "null"] },
            status: { type: "string", enum: VALID_STATUSES },
          },
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        assertTimestampMatch(project.updated_at, args.expected_updated_at, project.slug || project.id);

        const patch = {};
        if (args.title !== undefined) {
          const t = String(args.title).trim();
          if (!t || t.length > 200) throw new McpToolError("title must be 1..200 chars.", "invalid_args");
          patch.title = t;
        }
        if (args.new_slug !== undefined) {
          const s = String(args.new_slug).trim().toLowerCase();
          if (!isValidSlug(s)) throw new McpToolError("new_slug format is invalid.", "invalid_args");
          patch.slug = s;
        }
        if (args.summary !== undefined) patch.summary = String(args.summary).trim();
        if (args.category !== undefined) patch.category = String(args.category).trim() || "UI Component";
        if (args.project_url !== undefined) patch.project_url = assertValidUrl(args.project_url, "project_url");
        if (args.github_url !== undefined) patch.github_url = assertValidUrl(args.github_url, "github_url");
        if (args.status !== undefined) {
          if (!VALID_STATUSES.includes(args.status)) throw new McpToolError("Invalid status.", "invalid_args");
          patch.status = args.status;
          if (args.status === "archived") patch.is_published = false;
        }

        if (!Object.keys(patch).length) {
          throw new McpToolError("No fields provided to update.", "invalid_args");
        }

        const { data: updated, error } = await client
          .from("portfolio_projects")
          .update(patch)
          .eq("id", project.id)
          .select("id, title, slug, summary, category, status, is_published, updated_at")
          .single();
        if (error) throw error;

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "update",
          entity: "component",
          entityId: project.id,
          entityLabel: updated.title,
          changes: Object.fromEntries(Object.keys(patch).map((k) => [k, { from: project[k], to: updated[k] }])),
        });

        return { updated: true, component: updated };
      },
    },
    {
      definition: {
        name: "admin_upsert_component_variant",
        description: "Create or update a UI component variant (`react_ts_tailwind` or `html_css_js`) and its validated dependencies.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            dependencies: {
              description: `Object or comma-separated name@x.y.z string. Allowed: ${ALLOWED_DEPENDENCIES.join(", ")}.`,
            },
          },
          required: ["format"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        if (!VALID_FORMATS.includes(args.format)) throw new McpToolError("Invalid format.", "invalid_args");
        const deps = normalizeDeps(args.dependencies);
        if (!deps.ok) throw new McpToolError(deps.error, "invalid_args");

        const existing = await resolveVariant(client, project.id, args.format);
        let variant;
        if (existing) {
          const { data, error } = await client
            .from("portfolio_component_variants")
            // Omitting dependencies must not wipe the ones already saved.
            .update(args.dependencies === undefined ? { format: args.format } : { dependencies: deps.value })
            .eq("id", existing.id)
            .select("id, format, entry_file, dependencies, build_state, updated_at")
            .single();
          if (error) throw error;
          variant = data;
        } else {
          const { data, error } = await client
            .from("portfolio_component_variants")
            .insert({
              portfolio_project_id: project.id,
              format: args.format,
              dependencies: deps.value,
              build_state: args.format === "html_css_js" ? "built" : "none",
              sort_order: args.format === "react_ts_tailwind" ? 0 : 1,
            })
            .select("id, format, entry_file, dependencies, build_state, updated_at")
            .single();
          if (error) throw error;
          variant = data;
        }
        await touchProject(client, project.id);

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: existing ? "update" : "insert",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} (${args.format})`,
          changes: { format: args.format, dependencies: variant.dependencies },
        });
        return { variant };
      },
    },
    {
      definition: {
        name: "admin_upsert_component_file",
        description: "Add or replace ONE source file in a component variant (creates the variant automatically if missing). The first file becomes the entry file automatically. A generated preview is rebuilt after the change.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            path: { type: "string", description: "Relative file path, e.g. src/Button.tsx." },
            source: { type: "string", description: `Full source text (max ${MAX_SOURCE_CHARS} chars).` },
            is_entry: { type: "boolean", description: "Set true to mark this file as the single entry file. The first file uploaded to a variant becomes the entry automatically." },
            sort_order: { type: "integer" },
            expected_updated_at: { type: "string", description: "Optional ISO timestamp for optimistic concurrency on existing file." },
          },
          required: ["format", "path", "source"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        if (!VALID_FORMATS.includes(args.format)) throw new McpToolError("Invalid format.", "invalid_args");

        const pathCheck = validateFilePath(args.path);
        if (!pathCheck.ok) throw new McpToolError(pathCheck.error, "validation_error");
        if (pathCheck.value === PREVIEW_FILE) {
          throw new McpToolError(`Use admin_set_component_preview to edit ${PREVIEW_FILE}.`, "invalid_args");
        }
        const source = String(args.source ?? "");
        if (source.length > MAX_SOURCE_CHARS) {
          throw new McpToolError(`${pathCheck.value} exceeds ${MAX_SOURCE_CHARS} characters.`, "validation_error");
        }

        let variant = await resolveVariant(client, project.id, args.format);
        if (!variant) {
          const { data: created, error } = await client
            .from("portfolio_component_variants")
            .insert({
              portfolio_project_id: project.id,
              format: args.format,
              dependencies: {},
              build_state: args.format === "html_css_js" ? "built" : "none",
              sort_order: args.format === "react_ts_tailwind" ? 0 : 1,
            })
            .select("id, portfolio_project_id, format, entry_file, dependencies, build_state, updated_at")
            .single();
          if (error) throw error;
          variant = created;
        }

        const existingFiles = await loadVariantFiles(client, variant.id);
        const srcFiles = existingFiles.filter((f) => f.path !== PREVIEW_FILE);
        const existing = srcFiles.find((f) => f.path === pathCheck.value);
        if (existing) {
          assertTimestampMatch(existing.updated_at, args.expected_updated_at, pathCheck.value);
        } else if (srcFiles.length >= MAX_FILES) {
          throw new McpToolError(`Variant already has the maximum of ${MAX_FILES} source files.`, "validation_error");
        }

        const shouldBeEntry = args.is_entry === true || (!existing && srcFiles.length === 0);
        if (shouldBeEntry) {
          // Clear previous entry flag so there is always at most one.
          const prevEntries = srcFiles.filter((f) => f.is_entry && f.path !== pathCheck.value).map((f) => f.id);
          if (prevEntries.length) {
            const { error: clrErr } = await client
              .from("portfolio_component_files")
              .update({ is_entry: false })
              .in("id", prevEntries);
            if (clrErr) throw clrErr;
          }
        }

        const values = {
          variant_id: variant.id,
          path: pathCheck.value,
          source,
          is_entry: existing ? (args.is_entry !== undefined ? Boolean(args.is_entry) : existing.is_entry) : shouldBeEntry,
          sort_order: args.sort_order !== undefined ? Number(args.sort_order) : (existing ? existing.sort_order : srcFiles.length),
        };

        let saved;
        if (existing) {
          const { data, error } = await client
            .from("portfolio_component_files")
            .update(values)
            .eq("id", existing.id)
            .select("id, path, is_entry, sort_order, updated_at")
            .single();
          if (error) throw error;
          saved = data;
        } else {
          const { data, error } = await client
            .from("portfolio_component_files")
            .insert(values)
            .select("id, path, is_entry, sort_order, updated_at")
            .single();
          if (error) throw error;
          saved = data;
        }

        const meta = await syncVariantMeta(client, variant);
        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: existing ? "update" : "insert",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} — ${pathCheck.value}`,
          changes: { format: args.format, path: pathCheck.value, chars: source.length, is_entry: saved.is_entry },
        });

        return {
          action: existing ? "updated" : "created",
          file: { ...saved, chars: source.length },
          variant: meta,
        };
      },
    },
    {
      definition: {
        name: "admin_patch_component_file",
        description: "Apply a targeted search-and-replace edit inside ONE existing file (great for large files without re-sending everything).",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            path: { type: "string" },
            find: { type: "string", description: "Exact substring to replace." },
            replace: { type: "string", description: "Replacement text." },
            replace_all: { type: "boolean", description: "Replace all occurrences (default false; requires a unique match when false)." },
            expected_updated_at: { type: "string" },
          },
          required: ["format", "path", "find", "replace"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const variant = await resolveVariant(client, project.id, args.format);
        if (!variant) throw new McpToolError(`Variant ${args.format} not found.`, "not_found");
        const path = String(args.path || "").trim();
        const find = String(args.find ?? "");
        const replace = String(args.replace ?? "");
        if (!find) throw new McpToolError("find must be non-empty.", "invalid_args");

        const { data: file, error } = await client
          .from("portfolio_component_files")
          .select("id, path, source, updated_at")
          .eq("variant_id", variant.id)
          .eq("path", path)
          .maybeSingle();
        if (error) throw error;
        if (!file) throw new McpToolError(`File "${path}" not found.`, "not_found");
        assertTimestampMatch(file.updated_at, args.expected_updated_at, path);

        const source = String(file.source || "");
        const occurrences = source.split(find).length - 1;
        if (occurrences === 0) throw new McpToolError(`Target text not found in "${path}".`, "not_found");
        if (occurrences > 1 && !args.replace_all) {
          throw new McpToolError(`Target text matched ${occurrences} times in "${path}". Provide more context or set replace_all=true.`, "conflict");
        }

        const nextSource = args.replace_all ? source.split(find).join(replace) : source.replace(find, () => replace);
        if (path === PREVIEW_FILE) assertPreviewScripts(nextSource);
        const limit = path === PREVIEW_FILE ? MAX_PREVIEW_CHARS : MAX_SOURCE_CHARS;
        if (nextSource.length > limit) {
          throw new McpToolError(`Patched file exceeds ${limit} characters.`, "validation_error");
        }

        const { data: saved, error: updErr } = await client
          .from("portfolio_component_files")
          .update({ source: nextSource })
          .eq("id", file.id)
          .select("id, path, updated_at")
          .single();
        if (updErr) throw updErr;

        // Patching the preview itself must not overwrite the patch with a rebuild.
        const meta = await syncVariantMeta(client, variant, { rebuildPreview: path !== PREVIEW_FILE });
        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "update",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} — ${path}`,
          changes: { format: args.format, path, replacements: args.replace_all ? occurrences : 1, from_chars: source.length, to_chars: nextSource.length },
        });

        return {
          patched: true,
          replacements: args.replace_all ? occurrences : 1,
          file: { ...saved, chars: nextSource.length },
          variant: meta,
        };
      },
    },
    {
      definition: {
        name: "admin_delete_component_file",
        description: "Delete one file from a component variant. Refuses to delete the entry file or the last remaining source file.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            path: { type: "string" },
          },
          required: ["format", "path"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const variant = await resolveVariant(client, project.id, args.format);
        if (!variant) throw new McpToolError(`Variant ${args.format} not found.`, "not_found");

        const path = String(args.path || "").trim();
        const files = await loadVariantFiles(client, variant.id);
        const target = files.find((f) => f.path === path);
        if (!target) throw new McpToolError(`File "${path}" not found.`, "not_found");

        const srcFiles = files.filter((f) => f.path !== PREVIEW_FILE);
        if (path !== PREVIEW_FILE) {
          if (srcFiles.length <= 1) {
            throw new McpToolError("Cannot delete the last remaining source file.", "validation_error");
          }
          if (target.is_entry) {
            throw new McpToolError("Cannot delete the entry file. Mark another file as is_entry=true first.", "validation_error");
          }
        }

        const { error } = await client.from("portfolio_component_files").delete().eq("id", target.id);
        if (error) throw error;

        const meta = await syncVariantMeta(client, variant);
        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "delete",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} — ${path}`,
          changes: { format: args.format, path },
        });
        return { deleted: true, path, variant: meta };
      },
    },
    {
      definition: {
        name: "admin_set_component_preview",
        description: `Set or update the standalone sandboxed preview page stored at ${PREVIEW_FILE}. Remember it runs with CSP: ${PREVIEW_CSP}`,
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS },
            html: { type: "string", description: "Standalone HTML document for the sandboxed srcdoc iframe." },
          },
          required: ["format", "html"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const variant = await resolveVariant(client, project.id, args.format);
        if (!variant) throw new McpToolError(`Variant ${args.format} not found.`, "not_found");

        const html = String(args.html ?? "");
        if (html.length > MAX_PREVIEW_CHARS) {
          throw new McpToolError(`Preview HTML exceeds ${MAX_PREVIEW_CHARS} characters.`, "validation_error");
        }

        assertPreviewScripts(html);
        const existing = await savePreview(client, variant.id, html);

        const meta = await syncVariantMeta(client, variant, { rebuildPreview: false });
        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: existing ? "update" : "insert",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} — ${PREVIEW_FILE}`,
          changes: { format: args.format, chars: html.length },
        });
        return { saved: true, chars: html.length, variant: meta };
      },
    },
    {
      definition: {
        name: "admin_generate_component_preview",
        description: "Preferred way to make a preview: builds it from the variant's files (React/TSX, or HTML with its CSS and JS modules) and stores it, replacing any existing one. It is rebuilt automatically when those files change, and syntax or import errors are returned (types are not checked). React can only import react and react-dom.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            format: { type: "string", enum: VALID_FORMATS, description: "Default: react_ts_tailwind if present, else html_css_js." },
            demo: { type: "string", description: "Optional TSX module whose default export renders the component with sample props. Import component files as \"./src/Name\". Without it, the entry file's export is rendered with no props." },
            body_class: { type: "string", description: "Optional Tailwind classes for the preview page body." },
          },
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const variant = args.format
          ? await resolveVariant(client, project.id, args.format)
          : (await resolveVariant(client, project.id, "react_ts_tailwind")) || (await resolveVariant(client, project.id, "html_css_js"));
        if (!variant) throw new McpToolError("This component has no such variant.", "not_found");

        const sources = (await loadVariantFiles(client, variant.id)).filter((f) => f.path !== PREVIEW_FILE);
        let html;
        try {
          html = await buildPreview(variant.format, sources, { demo: args.demo, body_class: args.body_class });
          assertPreviewScripts(html);
        } catch (err) {
          throw new McpToolError(`Preview build failed: ${err.message}`, "build_error");
        }
        const existed = await savePreview(client, variant.id, html);
        const meta = await syncVariantMeta(client, variant, { rebuildPreview: false });

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: existed ? "update" : "insert",
          entity: "component",
          entityId: project.id,
          entityLabel: `${project.title} — ${PREVIEW_FILE}`,
          changes: { format: variant.format, chars: html.length, generated: true },
        });
        return { saved: true, chars: html.length, variant: meta };
      },
    },
    {
      definition: {
        name: "admin_set_component_published",
        description: "Publish or unpublish a UI component. When publishing, validates that every variant passes `validateVariantDraft` and optionally triggers a static site rebuild.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            is_published: { type: "boolean" },
            rebuild: { type: "boolean", description: "Trigger Vercel deploy hook after changing publish state (default true)." },
          },
          required: ["is_published"],
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const publish = Boolean(args.is_published);

        if (publish) {
          if (!project.slug) throw new McpToolError("Assign a valid slug before publishing.", "validation_error");
          if (project.status === "archived") {
            throw new McpToolError("Cannot publish an archived component. Set status to 'active' or 'featured' first.", "validation_error");
          }
          const full = await getComponent(client, { id: project.id, includeDrafts: true, includeSource: true, env });
          if (!full || !full.variants.length) {
            throw new McpToolError("Add at least one variant with source files before publishing.", "validation_error");
          }
          for (const v of full.variants) {
            const errs = validateVariantDraft({
              preview: "",
              depsText: formatDependencies(v.dependencies),
              files: v.files,
            });
            if (errs.length) {
              throw new McpToolError(`Variant ${v.format} failed validation: ${errs.join(" ")}`, "validation_error");
            }
          }
        }

        const { data: updated, error } = await client
          .from("portfolio_projects")
          .update({ is_published: publish })
          .eq("id", project.id)
          .select("id, title, slug, status, is_published, updated_at")
          .single();
        if (error) throw error;

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "update",
          entity: "component",
          entityId: project.id,
          entityLabel: updated.title,
          changes: { is_published: { from: project.is_published, to: publish } },
        });

        let rebuild = null;
        if (args.rebuild !== false) {
          rebuild = await triggerDeployRebuild(env, fetchImpl).catch((e) => ({ ok: false, error: e.message }));
        }
        return { component: updated, rebuild };
      },
    },
    {
      definition: {
        name: "admin_archive_ui_component",
        description: "Soft-delete (archive and unpublish) a UI component. Hard-delete is intentionally disabled.",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            slug: { type: "string" },
            rebuild: { type: "boolean", description: "Trigger deploy hook after archiving (default true)." },
          },
          additionalProperties: false,
        },
      },
      handler: async (args, ctx) => {
        const client = getClient();
        const project = await resolveProject(client, args);
        const { data: updated, error } = await client
          .from("portfolio_projects")
          .update({ status: "archived", is_published: false })
          .eq("id", project.id)
          .select("id, title, slug, status, is_published, updated_at")
          .single();
        if (error) throw error;

        await writeMcpAudit(client, {
          actor: ctx.actor,
          action: "update",
          entity: "component",
          entityId: project.id,
          entityLabel: updated.title,
          changes: { status: { from: project.status, to: "archived" }, is_published: { from: project.is_published, to: false } },
        });

        let rebuild = null;
        if (args.rebuild !== false) {
          rebuild = await triggerDeployRebuild(env, fetchImpl).catch((e) => ({ ok: false, error: e.message }));
        }
        return { archived: true, component: updated, rebuild };
      },
    },
    {
      definition: {
        name: "admin_trigger_rebuild",
        description: "Trigger the Vercel deploy hook so static work detail pages rebuild with latest Supabase data.",
        inputSchema: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
      handler: async (_args, ctx) => {
        const result = await triggerDeployRebuild(env, fetchImpl);
        await writeMcpAudit(getClient(), {
          actor: ctx.actor,
          action: "update",
          entity: "component",
          entityId: "deploy",
          entityLabel: "Vercel rebuild",
          changes: result,
        });
        return result;
      },
    },
  ];

  const resources = [
    {
      uri: "belal://admin/profile",
      name: "Belal Amr Mohamed — Profile Context",
      description: "Public profile snapshot for admin context.",
      mimeType: "application/json",
    },
    {
      uri: "belal://admin/components",
      name: "All UI Components (Including Drafts)",
      description: "Metadata catalog of every UI component including drafts and archived.",
      mimeType: "application/json",
    },
  ];

  async function readResource(uri) {
    const client = getClient();
    if (uri === "belal://admin/profile") {
      const data = await loadPublicProfile(client, env);
      return { uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) };
    }
    if (uri === "belal://admin/components") {
      const data = await listComponents(client, { includeDrafts: true, limit: 100, env });
      return { uri, mimeType: "application/json", text: JSON.stringify({ components: data }, null, 2) };
    }
    return null;
  }

  const prompts = [
    {
      definition: {
        name: "add_ui_component",
        description: "Step-by-step workflow to add a new multi-file UI component safely as a draft.",
        arguments: [
          { name: "title", description: "Display title of the new component.", required: true },
          { name: "format", description: `Component format (${VALID_FORMATS.join(" | ")}). Leave empty to let the assistant decide.`, required: false },
          { name: "summary", description: "Short summary.", required: false },
        ],
      },
      handler: async (args) => {
        const title = String(args.title || "").trim();
        const format = String(args.format || "").trim();
        const summary = String(args.summary || "").trim();
        if (format && !VALID_FORMATS.includes(format)) {
          throw new Error(`format must be one of: ${VALID_FORMATS.join(", ")} (or empty).`);
        }
        const formatText = format
          ? `in format \`${format}\``
          : `in whichever format (${VALID_FORMATS.map((f) => `\`${f}\``).join(" or ")}) suits it best; decide yourself and say which you chose`;
        return {
          description: `Add "${title}"${format ? ` (${format})` : ""} as a draft UI component.`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: [
                  `Add a new UI component titled "${title}" ${formatText}.${summary ? ` Summary: ${summary}` : ""}`,
                  "Follow this safe multi-file workflow:",
                  "1. Call `admin_create_ui_component` to create the draft record (use a clean lowercase hyphenated slug; do NOT publish yet).",
                  `2. Call \`admin_upsert_component_variant\` with allowed exact-version dependencies (${ALLOWED_DEPENDENCIES.join(", ")}).`,
                  "3. Upload each file one by one with `admin_upsert_component_file`, marking exactly one file with `is_entry: true`.",
                  "4. HTML previews are built automatically; for React call `admin_generate_component_preview`.",
                  "5. Call `admin_get_ui_component` to verify the manifest, entry file, and preview, then report back before publishing.",
                ].join("\n"),
              },
            },
          ],
        };
      },
    },
    {
      definition: {
        name: "build_component_zip",
        description: "Build a UI component as one ZIP file that the owner uploads in the dashboard.",
        arguments: [
          { name: "title", description: "Display title. Leave empty to let Claude choose, or to keep the title when editing.", required: false },
          { name: "component_formats", description: "React + TypeScript + Tailwind, HTML / CSS / JS, Both, or Auto (default): Claude decides from the component, or keeps the existing formats when editing.", required: false },
          { name: "edit_existing", description: "Edit Existing: slug of the component to update. Leave empty to build a new one.", required: false },
          { name: "source", description: "What to build it from (files, project or description).", required: false },
        ],
      },
      handler: async (args) => {
        const title = String(args.title || "").trim();
        const source = String(args.source || "").trim();
        // Prompt arguments are free text, so accept the label or the id, ignoring spacing and case.
        const key = (value) => value.toLowerCase().replace(/[^a-z]/g, "");
        const wanted = key(String(args.component_formats || ""));
        const format = VALID_FORMATS.find((f) => wanted === key(f) || wanted === key(FORMATS[f].label));
        const both = wanted === "both";
        if (!format && !both && wanted && wanted !== "auto") {
          throw new Error(`component_formats must be ${VALID_FORMATS.map((f) => `"${FORMATS[f].label}"`).join(", ")}, "Both" or "Auto" (or empty).`);
        }
        const slug = String(args.edit_existing || "").trim();
        if (slug && !isValidSlug(slug)) {
          throw new Error("edit_existing must be a component slug: lowercase letters, digits and hyphens.");
        }
        const name = slug
          ? `the existing UI component "${slug}"`
          : title ? `the UI component "${title}"` : "a UI component";
        let formatText;
        if (both) {
          formatText = `Format: both. Deliver ${VALID_FORMATS.map((f) => `${FORMATS[f].label} in ${f}/`).join(" and ")}, with the same design and behavior.${slug ? " Port any format the component does not have yet." : ""}`;
        } else if (format) {
          formatText = `Format: ${FORMATS[format].label} only, in ${format}/.${slug ? " The upload leaves any other format unchanged, so tell me if it will now differ." : ""}`;
        } else if (slug) {
          formatText = "Format: keep exactly the formats the component already has.";
        } else {
          formatText = "Format: decide from the component itself and say which you chose. Keep its original technology (an HTML / CSS / JS component stays HTML / CSS / JS).";
        }
        const editSteps = [
          `This is an edit. First call \`admin_get_ui_component\` for "${slug}" with \`include_preview: true\`, then read every source file with \`admin_get_ui_component_file\`. If the slug does not exist, stop and tell me; do not create a new component.`,
          `Keep slug "${slug}" in meta.json. ${title ? `Change the title to "${title}".` : "Keep the current title."} Keep the other details, entry files and dependencies unless the change requires otherwise.`,
          "Uploading replaces all files of each format in the ZIP, so include the unchanged files too.",
          "For React, read the current demo with `admin_get_ui_component_file` (path demo.tsx). The upload keeps it when the ZIP has none, so include demo.tsx only to change it. Include preview.html if the current preview is hand-written.",
          "Include cover.mp4 and cover.png only if the appearance or interactions change; otherwise the current cover is kept.",
          ...(source ? [] : ["If I have not said what to change, ask me before building."]),
        ];
        return {
          description: `${slug ? "Update" : "Build"} ${name} as an uploadable ZIP.`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: [
                  `${slug ? "Update" : "Build"} ${name} as a ZIP file for me to upload.${source ? ` ${slug ? "Changes" : "Source"}: ${source}` : ""}`,
                  ...(slug ? editSteps : title ? [] : ["Choose a clear, short title for it yourself and tell me what you chose."]),
                  formatText,
                  "Do not send its code through MCP tools and do not add it to the portfolio repository.",
                  "ZIP layout:",
                  "- meta.json: slug, title, summary, category, optional project_url, github_url, entry, dependencies",
                  "- cover.mp4 (default): H.264, yuv420p, faststart, no audio, 4:3 (1440x1080), 5-12 s seamless loop, under 3 MB, showing the working component's main interactions.",
                  "- cover.png (required): poster frame taken from the video, also 4:3.",
                  "- Use only an image cover (cover.png) if I ask for it, or if video can't be rendered; if you fall back to image-only, explicitly say so.",
                  `- html_css_js/ and/or react_ts_tailwind/ with the sources (at most ${MAX_FILES} files each)`,
                  "- react_ts_tailwind/demo.tsx: optional, renders the component with sample data",
                  `Rules: previews run under this CSP: ${PREVIEW_CSP}. Use mock data. HTML entry is index.html; local CSS and ES modules are bundled by the server. React may only import react and react-dom. Dependencies: ${ALLOWED_DEPENDENCIES.join(", ")} at exact versions.`,
                  "Make it responsive, keyboard accessible and reduced-motion friendly. Test it in a browser, including a phone width, before giving me the ZIP.",
                  ...(slug ? [] : ["Uploading an existing slug updates that component, so check `admin_list_ui_components` first."]),
                ].join("\n"),
              },
            },
          ],
        };
      },
    },
    {
      definition: {
        name: "create_component_video_cover",
        description: "Generate a seamless 4:3 looping MP4 video cover (and matching poster frame) for an existing UI component.",
        arguments: [
          { name: "slug", description: "Slug of the existing UI component.", required: true },
          { name: "focus", description: "Optional interaction or state to highlight in the loop.", required: false },
        ],
      },
      handler: async (args) => {
        const slug = String(args.slug || "").trim();
        if (!isValidSlug(slug)) {
          throw new Error("slug must be lowercase letters, digits and hyphens.");
        }
        const focus = String(args.focus || "").trim();
        return {
          description: `Create a looping video cover for "${slug}".`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: [
                  `Create a looping video cover for the existing UI component "${slug}".${focus ? ` Highlight: ${focus}.` : ""}`,
                  "1. Call `admin_get_ui_component` (with `include_preview: true`). If the slug does not exist, stop and tell me.",
                  "2. Read its source files with `admin_get_ui_component_file` so you know its main interactions and visual states.",
                  "3. Render the live component in a browser at 1440x1080 (4:3) with clean framing and record a 5-12 s seamless loop showing its main interactions.",
                  "4. Encode `cover.mp4` as: H.264, `yuv420p`, `faststart`, no audio, 1440x1080 (4:3), under 3 MB.",
                  "5. Extract a crisp 4:3 poster frame from the video as `cover.png`.",
                  "6. Before calling `admin_create_upload`, run one quick connectivity check to `supabase.co` (e.g. `curl -sI -m 5 https://supabase.co` or the project's Supabase host). If it is blocked (e.g. HTTP 403 / CONNECT tunnel failed), skip `admin_create_upload` and `admin_add_asset` immediately to save credits and just deliver `cover.mp4` and `cover.png` for me to upload in `/admin`. Only if it is reachable, upload both using `admin_create_upload` + PUT + `admin_add_asset` (`role: \"cover\"`, `media_kind: \"video\"` with `mime_type: \"video/mp4\"` and `byte_size` for `cover.mp4` under `covers/<id>/`; `role: \"cover\"`, `media_kind: \"image\"` for `cover.png` under `assets/<id>/`).",
                  "7. Do not modify the component's source code unless I ask.",
                ].join("\n"),
              },
            },
          ],
        };
      },
    },
    {
      definition: {
        name: "audit_ui_component",
        description: "Review an existing UI component for validation, preview CSP compatibility, accessibility, and code quality.",
        arguments: [
          { name: "slug", description: "Slug of the component to audit.", required: true },
        ],
      },
      handler: async (args) => {
        const slug = String(args.slug || "").trim();
        return {
          description: `Audit the "${slug}" UI component.`,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: [
                  `Audit the UI component with slug "${slug}":`,
                  "1. Call `admin_get_ui_component` (with `include_preview: true`).",
                  "2. Fetch its source files via `admin_get_ui_component_file`.",
                  `3. Check: (a) single entry file per variant, (b) dependencies match allowlist (${ALLOWED_DEPENDENCIES.join(", ")}), (c) .preview/index.html works under CSP without same-origin assumptions, (d) keyboard/ARIA accessibility, responsive layout, and reduced-motion handling.`,
                  "4. List concrete fixes and offer to apply surgical patches using `admin_patch_component_file`.",
                ].join("\n"),
              },
            },
          ],
        };
      },
    },
  ];

  return createMcpDispatcher({
    name: "belal-portfolio-admin",
    version: "1.2.0",
    instructions,
    tools: annotate([...tools, ...createWorkTools({ getClient, env, fetchImpl })], {
      readOnly: ["admin_list_ui_components", "admin_get_ui_component", "admin_get_ui_component_file", ...WORK_TOOL_HINTS.readOnly],
      // Destructive = can overwrite, remove or take something offline.
      destructive: [
        ...WORK_TOOL_HINTS.destructive,
        "admin_update_ui_component", "admin_upsert_component_variant", "admin_upsert_component_file",
        "admin_patch_component_file", "admin_delete_component_file", "admin_set_component_preview",
        "admin_generate_component_preview", "admin_set_component_published", "admin_archive_ui_component",
      ],
      additive: ["admin_create_ui_component", "admin_trigger_rebuild", ...WORK_TOOL_HINTS.additive],
      external: ["admin_set_component_published", "admin_archive_ui_component", "admin_trigger_rebuild", ...WORK_TOOL_HINTS.external],
    }),
    resources,
    prompts,
    readResource,
  });
}
