// Admin MCP tools for every work type: records, media assets, publishing and order.
import { randomUUID } from "node:crypto";
import {
  ALT_MAX, CAPTION_MAX, COVER_VIDEO_MAX_BYTES, COVER_VIDEO_TYPES, IMAGE_ROLES, MAX_ASSETS_PER_CASE, VIDEO_BUCKET, VIDEO_MAX_BYTES,
  assetFolder, makeAssetPath, makeCoverVideoPath, makeVideoPath, nextSortOrder,
} from "../../public/js/site/asset-model.js";
import { TYPE_TO_SEGMENT, isValidSlug, itemUrl } from "../../public/js/site/item-path.js";
import { McpToolError } from "./mcpProtocol.js";
import { triggerDeployRebuild, writeMcpAudit } from "./portfolioData.js";

const IMAGE_BUCKET = "portfolio-images";
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const WORK_TYPES = Object.keys(TYPE_TO_SEGMENT);
const URL_FIELDS = ["project_url", "github_url", "android_url", "android_lite_url"];
const COLUMNS = `id, title, slug, summary, category, work_type, status, is_published, sort_order, updated_at, ${URL_FIELDS.join(", ")}`;
const ASSET_COLUMNS = "id, media_kind, role, bucket, storage_path, external_url, alt_text, caption, sort_order";
const ROLES = [...IMAGE_ROLES, "edited_video"];

const invalid = (message) => new McpToolError(message, "validation_error");
const ok = ({ data, error }) => { if (error) throw error; return data; };

async function findWork(client, slug) {
  return ok(await client.from("portfolio_projects").select(COLUMNS).eq("slug", String(slug || "")).maybeSingle());
}

async function requireWork(client, slug) {
  const work = await findWork(client, slug);
  if (!work) throw new McpToolError(`Work "${slug}" not found.`, "not_found");
  return work;
}

async function listAssets(client, projectId) {
  const rows = ok(await client.from("portfolio_assets").select(ASSET_COLUMNS).eq("portfolio_project_id", projectId)) || [];
  return rows.sort((a, b) => a.sort_order - b.sort_order);
}

// A client-chosen asset_key (UUID) makes re-running an upload land on the same object.
function objectFor(work, contentType, assetKey, role) {
  const key = assetKey || randomUUID();
  if (role === "cover" && Object.hasOwn(COVER_VIDEO_TYPES, contentType)) {
    return { bucket: VIDEO_BUCKET, path: makeCoverVideoPath(work.id, key, COVER_VIDEO_TYPES[contentType]), max: COVER_VIDEO_MAX_BYTES };
  }
  if (contentType === "video/mp4") return { bucket: VIDEO_BUCKET, path: makeVideoPath(work.id, key), max: VIDEO_MAX_BYTES };
  const ext = IMAGE_EXT[contentType];
  if (!ext) throw invalid(`Unsupported type ${contentType}. Use ${[...Object.keys(IMAGE_EXT), "video/mp4", "video/webm (with role: cover)"].join(", ")}.`);
  return { bucket: IMAGE_BUCKET, path: makeAssetPath(work.id, key, ext), max: IMAGE_MAX_BYTES };
}

async function objectExists(client, bucket, path) {
  const cut = path.lastIndexOf("/");
  const name = path.slice(cut + 1);
  const rows = ok(await client.storage.from(bucket).list(path.slice(0, cut), { search: name }));
  return (rows || []).some((r) => r.name === name);
}

export function createWorkTools({ getClient, env, fetchImpl }) {
  const str = { type: "string" };
  const tool = (name, description, properties, required, handler) => ({
    definition: { name, description, inputSchema: { type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false } },
    handler,
  });
  const audit = (ctx, action, work, changes) => writeMcpAudit(getClient(), {
    actor: ctx.actor, action, entity: "project", entityId: work.id, entityLabel: work.title, changes,
  });
  const rebuild = () => triggerDeployRebuild(env, fetchImpl).catch((e) => ({ ok: false, error: e.message }));

  return [
    tool("admin_list_works", "List portfolio items of every type, drafts included.",
      { work_type: { type: "string", enum: WORK_TYPES } }, [],
      async ({ work_type }) => {
        let query = getClient().from("portfolio_projects").select(COLUMNS);
        if (work_type) query = query.eq("work_type", work_type);
        const rows = ok(await query) || [];
        rows.sort((a, b) => a.sort_order - b.sort_order);
        return { count: rows.length, works: rows.map(({ id, title, slug, work_type: type, status, is_published }) => ({ id, title, slug, work_type: type, status, is_published })) };
      }),

    tool("admin_get_work", "Get one portfolio item with its media assets.", { slug: str }, ["slug"],
      async ({ slug }) => {
        const client = getClient();
        const work = await requireWork(client, slug);
        return { work: { ...work, url: itemUrl(work) }, assets: await listAssets(client, work.id) };
      }),

    tool("admin_save_work", "Create (as a draft) or update a portfolio item of any type, matched by slug. Omitted fields are kept; an empty URL clears it. Never changes the published state.",
      {
        slug: str, work_type: { type: "string", enum: WORK_TYPES }, title: str, summary: str, category: str,
        status: { type: "string", enum: ["active", "featured"] },
        ...Object.fromEntries(URL_FIELDS.map((f) => [f, str])),
      }, ["slug"],
      async (args, ctx) => {
        const client = getClient();
        if (!isValidSlug(args.slug) || args.slug.length > 80) throw invalid("Slug: lowercase letters, digits and hyphens, max 80.");
        const existing = await findWork(client, args.slug);
        const values = {};
        for (const field of ["title", "summary", "category", "status", ...URL_FIELDS]) {
          if (args[field] !== undefined) values[field] = String(args[field]).trim();
        }
        for (const field of URL_FIELDS) {
          if (values[field] === undefined) continue;
          if (values[field] && !/^https:\/\/\S+$/i.test(values[field])) throw invalid(`${field} must be an https:// URL.`);
          values[field] ||= null;
        }
        if (values.title === "") throw invalid("Title cannot be empty.");
        if (existing && args.work_type && existing.work_type && args.work_type !== existing.work_type) {
          throw invalid(`"${args.slug}" is a ${existing.work_type}; its type cannot be changed here.`);
        }
        if (!existing && (!args.work_type || !values.title)) throw invalid("A new item needs work_type and title.");
        let saved;
        if (existing) {
          if (args.work_type) values.work_type = args.work_type;
          saved = ok(await client.from("portfolio_projects").update(values).eq("id", existing.id).select(COLUMNS).single());
        } else {
          const row = { category: args.work_type === "ui_component" ? "UI Component" : "Web Development", ...values, slug: args.slug, work_type: args.work_type, is_published: false };
          saved = ok(await client.from("portfolio_projects").insert(row).select(COLUMNS).single());
        }
        await audit(ctx, existing ? "update" : "insert", saved, values);
        return { action: existing ? "updated" : "created", work: saved };
      }),

    tool("admin_set_work_published", "Publish or unpublish a website, app, graphic case or video. UI components use admin_set_component_published.",
      { slug: str, is_published: { type: "boolean" }, rebuild: { type: "boolean" } }, ["slug", "is_published"],
      async (args, ctx) => {
        const client = getClient();
        const work = await requireWork(client, args.slug);
        if (work.work_type === "ui_component") throw invalid("Use admin_set_component_published for UI components.");
        const publish = args.is_published === true;
        if (publish) {
          if (work.status === "archived") throw invalid("Archived items cannot be published.");
          const assets = await listAssets(client, work.id);
          if (work.work_type === "edited_video") {
            if (!assets.some((a) => a.media_kind === "video")) throw invalid("Add at least one video asset before publishing.");
          } else if (!assets.some((a) => a.media_kind === "image" || a.role === "cover")) {
            throw invalid("Add at least one image or cover asset before publishing.");
          }
        }
        const saved = ok(await client.from("portfolio_projects").update({ is_published: publish }).eq("id", work.id).select(COLUMNS).single());
        await audit(ctx, "update", saved, { is_published: publish });
        return { work: { ...saved, url: itemUrl(saved) }, rebuild: args.rebuild === false ? null : await rebuild() };
      }),

    tool("admin_create_upload", "Get a one-time signed URL to upload an image (max 5 MB, GIFs stay animated), a looping cover video (role: 'cover', MP4/WebM, max 15 MB, 4:3 recommended), or an edited video MP4 (role: 'edited_video', max 50 MB). PUT the raw bytes to upload_url, then call admin_add_asset with the returned bucket and storage_path. Binary files never pass through this server.",
      { slug: str, content_type: str, byte_size: { type: "integer", minimum: 1 }, role: { type: "string", enum: ROLES }, asset_key: { type: "string", description: "Optional UUID; reuse it to overwrite the same object." } },
      ["slug", "content_type", "byte_size"],
      async (args) => {
        const client = getClient();
        const work = await requireWork(client, args.slug);
        const { bucket, path, max } = objectFor(work, args.content_type, args.asset_key, args.role);
        if (args.byte_size > max) throw invalid(`File is too large (limit ${max / 1048576} MB).`);
        const data = ok(await client.storage.from(bucket).createSignedUploadUrl(path, { upsert: true }));
        return { bucket, storage_path: path, upload_url: data.signedUrl };
      }),

    tool("admin_add_asset", "Attach an uploaded object (bucket + storage_path) or an https media URL (external_url) to an item. For looping video covers pass role: 'cover', media_kind: 'video' (or bucket: 'portfolio-videos'), and a storage_path under covers/<id>/. Calling it again for the same source updates that asset.",
      { slug: str, role: { type: "string", enum: ROLES }, media_kind: { type: "string", enum: ["image", "video"] }, bucket: str, storage_path: str, external_url: str, mime_type: str, byte_size: { type: "integer", minimum: 0 }, alt_text: str, caption: str, sort_order: { type: "integer" } },
      ["slug", "role"],
      async (args, ctx) => {
        const client = getClient();
        const work = await requireWork(client, args.slug);
        if (!ROLES.includes(args.role)) throw invalid("Invalid role.");
        if (String(args.alt_text || "").length > ALT_MAX || String(args.caption || "").length > CAPTION_MAX) throw invalid("Alt text or caption is too long.");
        const video = args.role === "edited_video"
          || args.media_kind === "video"
          || (args.role === "cover" && args.bucket === VIDEO_BUCKET);
        if (video && args.role !== "edited_video" && args.role !== "cover") {
          throw invalid("Video assets must use role 'cover' (looping cover) or 'edited_video'.");
        }
        let source;
        if (args.storage_path) {
          const bucket = video ? VIDEO_BUCKET : IMAGE_BUCKET;
          const folder = video
            ? (args.role === "cover" ? `covers/${work.id}/` : `videos/${work.id}/`)
            : assetFolder(work.id);
          if (args.bucket !== bucket || !args.storage_path.startsWith(folder)) throw invalid(`For this role use bucket ${bucket} and a path under ${folder}.`);
          if (!(await objectExists(client, bucket, args.storage_path))) throw invalid("That object has not been uploaded yet.");
          source = { bucket, storage_path: args.storage_path };
        } else if (/^https:\/\/\S+$/i.test(args.external_url || "")) {
          source = { external_url: args.external_url };
        } else {
          throw invalid("Provide storage_path (with bucket) or an https external_url.");
        }
        const assets = await listAssets(client, work.id);
        const existing = assets.find((a) => (source.storage_path ? a.storage_path === source.storage_path : a.external_url === source.external_url));
        if (!existing && assets.length >= MAX_ASSETS_PER_CASE) throw invalid(`At most ${MAX_ASSETS_PER_CASE} assets per item.`);
        const values = { role: args.role, media_kind: video ? "video" : "image", ...source };
        for (const field of ["alt_text", "caption", "sort_order", "mime_type", "byte_size"]) if (args[field] !== undefined) values[field] = args[field];
        const query = existing
          ? client.from("portfolio_assets").update(values).eq("id", existing.id)
          : client.from("portfolio_assets").insert({ sort_order: nextSortOrder(assets), ...values, portfolio_project_id: work.id });
        const asset = ok(await query.select(ASSET_COLUMNS).single());
        await audit(ctx, existing ? "update" : "insert", work, { asset: asset.id, role: args.role });
        return { action: existing ? "updated" : "created", asset };
      }),

    tool("admin_delete_asset", "Remove one asset from an item, and its stored file if it lives in the item's own folder.",
      { slug: str, asset_id: str }, ["slug", "asset_id"],
      async (args, ctx) => {
        const client = getClient();
        const work = await requireWork(client, args.slug);
        const asset = (await listAssets(client, work.id)).find((a) => a.id === args.asset_id);
        if (!asset) throw new McpToolError("Asset not found on this item.", "not_found");
        ok(await client.from("portfolio_assets").delete().eq("id", asset.id));
        if (asset.storage_path && asset.storage_path.includes(`/${work.id}/`)) ok(await client.storage.from(asset.bucket).remove([asset.storage_path]));
        await audit(ctx, "delete", work, { asset: asset.id });
        return { deleted: asset.id };
      }),

    tool("admin_reorder_works", "Set the display order of items of one type: listed slugs come first, in the given order.",
      { work_type: { type: "string", enum: WORK_TYPES }, slugs: { type: "array", items: str } }, ["work_type", "slugs"],
      async (args, ctx) => {
        const client = getClient();
        const rows = ok(await client.from("portfolio_projects").select(COLUMNS).eq("work_type", args.work_type)) || [];
        rows.sort((a, b) => a.sort_order - b.sort_order);
        const first = [...new Set(args.slugs || [])].map((slug) => {
          const row = rows.find((r) => r.slug === slug);
          if (!row) throw new McpToolError(`"${slug}" is not a ${args.work_type}.`, "not_found");
          return row;
        });
        const ordered = [...first, ...rows.filter((r) => !first.includes(r))];
        for (const [index, row] of ordered.entries()) {
          ok(await client.from("portfolio_projects").update({ sort_order: (index + 1) * 10 }).eq("id", row.id));
        }
        await writeMcpAudit(client, { actor: ctx.actor, action: "reorder", entity: "project", entityId: args.work_type, entityLabel: args.work_type, changes: { slugs: args.slugs } });
        return { order: ordered.map((r) => r.slug) };
      }),
  ];
}

export const WORK_TOOL_HINTS = {
  readOnly: ["admin_list_works", "admin_get_work"],
  destructive: ["admin_save_work", "admin_set_work_published", "admin_add_asset", "admin_delete_asset", "admin_reorder_works"],
  additive: ["admin_create_upload"],
  external: ["admin_set_work_published"],
};
