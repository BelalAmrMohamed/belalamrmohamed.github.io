// Publishes showcase/<slug>/ to the portfolio through the admin MCP server. No AI tokens involved.
//   node scripts/publish-showcase.mjs <slug> [--dry-run] [--publish] [--force-live] [--prune]
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FORMATS, MAX_FILES, MAX_SOURCE_CHARS, blockedScriptSources, validateFilePath } from "../public/js/site/component-model.js";
import { isValidSlug } from "../public/js/site/item-path.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif", ".mp4": "video/mp4" };
const FIELDS = ["work_type", "title", "summary", "category", "status", "project_url", "github_url", "android_url", "android_lite_url"];
const PREVIEW = "preview.html";

const fail = (message) => { throw new Error(message); };

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.filter((e) => !e.name.startsWith(".")).map((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])));
  return nested.flat().sort();
}

// Same slug + same bytes always gives the same UUID, so re-runs do not duplicate media.
function assetKey(slug, bytes) {
  const h = createHash("sha256").update(slug).update(bytes).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

// Reads and validates everything locally, so a bad folder fails before any write.
export async function loadItem(dir, slug) {
  if (!isValidSlug(slug)) fail("Slug: lowercase letters, digits and hyphens.");
  const meta = JSON.parse(await readFile(join(dir, "meta.json"), "utf8"));
  if (!meta.title || !meta.work_type) fail("meta.json needs title and work_type.");
  const assets = [];
  for (const asset of meta.assets || []) {
    const ext = asset.file.slice(asset.file.lastIndexOf(".")).toLowerCase();
    const type = TYPES[ext] || fail(`Unsupported media type: ${asset.file}`);
    const bytes = await readFile(join(dir, asset.file));
    if (bytes.length > (type === "video/mp4" ? 50 : 5) * 1048576) fail(`${asset.file} is too large.`);
    assets.push({ ...asset, type, bytes });
  }
  const variants = [];
  for (const format of Object.keys(FORMATS)) {
    const base = join(dir, format);
    if (!existsSync(base)) continue;
    if (meta.work_type !== "ui_component") fail("Only ui_component items can have code folders.");
    const files = [];
    let preview = null;
    for (const file of await walk(base)) {
      const path = relative(base, file).split(sep).join("/");
      const source = await readFile(file, "utf8");
      if (source.length > MAX_SOURCE_CHARS) fail(`${format}/${path} is over ${MAX_SOURCE_CHARS} characters; split it.`);
      if (path === PREVIEW) { preview = source; continue; }
      const check = validateFilePath(path);
      if (!check.ok) fail(`${format}/${path}: ${check.error}`);
      files.push({ path, source });
    }
    if (!files.length || files.length > MAX_FILES) fail(`${format}: needs 1 to ${MAX_FILES} source files.`);
    const entry = meta.entry?.[format] || (format === "html_css_js" ? "index.html" : files[0].path);
    if (!files.some((f) => f.path === entry)) fail(`${format}: entry file ${entry} not found.`);
    if (preview) {
      const blocked = blockedScriptSources(preview);
      if (blocked.length) fail(`${format}/${PREVIEW} loads blocked scripts: ${blocked.join(", ")}`);
    }
    variants.push({ format, files, entry, preview, dependencies: meta.dependencies?.[format] });
  }
  if (meta.work_type === "ui_component" && !variants.length) fail("A ui_component needs an html_css_js/ or react_ts_tailwind/ folder.");
  return { slug, meta, assets, variants };
}

export function mcpClient(url, token, fetchImpl = fetch) {
  let id = 0;
  return async (name, args) => {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || body?.error) fail(`${name}: ${body?.error?.message || `HTTP ${res.status}`}`);
    const out = JSON.parse(body.result.content[0].text);
    if (body.result.isError) fail(`${name}: ${out.error}`);
    return out;
  };
}

export async function publish(item, call, { publish: goLive = false, forceLive = false, prune = false, fetchImpl = fetch, log = console.log } = {}) {
  const { slug, meta } = item;
  const { works } = await call("admin_list_works", {});
  const existing = works.find((w) => w.slug === slug);
  if (existing?.is_published && !forceLive) fail(`"${slug}" is live; changes show immediately. Re-run with --force-live.`);

  const fields = Object.fromEntries(FIELDS.filter((f) => meta[f] !== undefined).map((f) => [f, meta[f]]));
  const saved = await call("admin_save_work", { slug, ...fields });
  log(`item ${saved.action}`);

  for (const variant of item.variants) {
    const { format, entry } = variant;
    // Entry first, so stale files (including an old entry) can be pruned afterwards.
    const ordered = [...variant.files].sort((a, b) => (b.path === entry) - (a.path === entry));
    for (const [index, file] of ordered.entries()) {
      await call("admin_upsert_component_file", { slug, format, ...file, is_entry: file.path === entry, sort_order: index });
      log(`${format}/${file.path}`);
    }
    if (variant.dependencies) await call("admin_upsert_component_variant", { slug, format, dependencies: variant.dependencies });
    const html = variant.preview || (format === "html_css_js" ? ordered[0].source : null);
    if (html) await call("admin_set_component_preview", { slug, format, html });
    else await call("admin_generate_component_preview", { slug, format });
    if (prune) {
      const remote = await call("admin_get_ui_component", { slug, format });
      for (const v of remote.variants.filter((x) => x.format === format)) {
        for (const file of v.files) {
          if (file.path.startsWith(".preview/") || variant.files.some((f) => f.path === file.path)) continue;
          await call("admin_delete_component_file", { slug, format, path: file.path });
          log(`removed ${format}/${file.path}`);
        }
      }
    }
  }

  for (const [index, asset] of item.assets.entries()) {
    const upload = await call("admin_create_upload", { slug, content_type: asset.type, byte_size: asset.bytes.length, asset_key: assetKey(slug, asset.bytes) });
    const res = await fetchImpl(upload.upload_url, { method: "PUT", headers: { "content-type": asset.type, "x-upsert": "true" }, body: asset.bytes });
    if (!res.ok) fail(`Upload of ${asset.file} failed: HTTP ${res.status}`);
    await call("admin_add_asset", {
      slug, role: asset.role || (asset.type === "video/mp4" ? "edited_video" : "gallery"),
      bucket: upload.bucket, storage_path: upload.storage_path,
      alt_text: asset.alt || "", caption: asset.caption || "", sort_order: index,
    });
    log(`uploaded ${asset.file}`);
  }

  if (goLive) {
    const toolName = meta.work_type === "ui_component" ? "admin_set_component_published" : "admin_set_work_published";
    await call(toolName, { slug, is_published: true });
    log("published");
  } else if (existing?.is_published) {
    await call("admin_trigger_rebuild", {});
    log("rebuild triggered");
  } else {
    log("saved as draft (add --publish when ready)");
  }
}

async function main(argv) {
  const slug = argv.find((a) => !a.startsWith("--")) || fail("Usage: node scripts/publish-showcase.mjs <slug> [--dry-run] [--publish] [--force-live] [--prune]");
  const item = await loadItem(join(ROOT, "showcase", slug), slug);
  if (argv.includes("--dry-run")) {
    console.log(`OK: ${item.meta.work_type}, ${item.variants.reduce((n, v) => n + v.files.length, 0)} source files, ${item.assets.length} assets`);
    return;
  }
  const envFile = join(ROOT, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const token = process.env.PORTFOLIO_MCP_TOKEN || fail("Set PORTFOLIO_MCP_TOKEN (create one in the admin dashboard).");
  const url = process.env.PORTFOLIO_MCP_URL || "https://belal-amr.vercel.app/api/mcp-admin";
  await publish(item, mcpClient(url, token), { publish: argv.includes("--publish"), forceLive: argv.includes("--force-live"), prune: argv.includes("--prune") });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
