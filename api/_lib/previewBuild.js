// Builds a variant's preview page from its TSX sources, so the preview cannot drift from the code.
// esbuild only bundles here (syntax and import errors are reported; types are not checked) and runs no component code.
import * as esbuild from "esbuild";
import { MAX_PREVIEW_CHARS, PREVIEW_CSP, GENERATED_PREVIEW as MARKER, isGeneratedPreview } from "../../public/js/site/component-model.js";

const CDN = "https://cdn.jsdelivr.net/npm";
const EXTENSIONS = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts"];
const LOADERS = { tsx: "tsx", ts: "ts", jsx: "jsx", js: "js", json: "json", css: "css" };

// React comes from the page as a global, so these imports resolve to small shims.
const SHIMS = {
  react: "module.exports = window.React;",
  "react-dom": "module.exports = window.ReactDOM;",
  "react-dom/client": "module.exports = window.ReactDOM;",
  "react/jsx-runtime": `const R = window.React;
export const Fragment = R.Fragment;
export function jsx(type, props, key) { return R.createElement(type, key === undefined ? props : { ...props, key }); }
export const jsxs = jsx;`,
};

export { isGeneratedPreview };

export function generatedPreviewOptions(html) {
  const match = MARKER.exec(String(html || ""));
  if (!match) return null;
  try {
    return JSON.parse(Buffer.from(match[1], "base64").toString("utf8"));
  } catch {
    return null;
  }
}

function join(fromFile, relative) {
  const parts = fromFile.split("/").slice(0, -1);
  for (const part of relative.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

function virtualFiles(files) {
  return {
    name: "component-files",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point") return { path: args.path, namespace: "file-row" };
        if (Object.hasOwn(SHIMS, args.path)) return { path: args.path, namespace: "shim" };
        if (!args.path.startsWith(".")) {
          return { errors: [{ text: `"${args.path}" cannot be imported: previews only provide react and react-dom.` }] };
        }
        const base = join(args.importer, args.path);
        const found = EXTENSIONS.map((ext) => base + ext).find((p) => files.has(p));
        return found
          ? { path: found, namespace: "file-row" }
          : { errors: [{ text: `"${args.path}" (imported by ${args.importer}) is not a file of this component.` }] };
      });
      build.onLoad({ filter: /.*/, namespace: "shim" }, (args) => ({ contents: SHIMS[args.path], loader: "js" }));
      build.onLoad({ filter: /.*/, namespace: "file-row" }, (args) => {
        const source = files.get(args.path);
        const ext = args.path.split(".").pop();
        // CSS imports are inlined into the page separately.
        if (ext === "css") return { contents: "", loader: "js" };
        return { contents: source, loader: LOADERS[ext] || "text" };
      });
    },
  };
}

const escapeScript = (s) => s.replace(/<\/(script)/gi, "<\\/$1");

/**
 * @param {Array<{path: string, source: string, is_entry?: boolean}>} sources component files (no preview row)
 * @param {{demo?: string, body_class?: string}} options
 *   demo: optional TSX module whose default export renders the component; import component files as "./src/...".
 */
export async function buildPreviewHtml(sources, options = {}) {
  const demo = String(options.demo || "");
  const bodyClass = String(options.body_class || "m-0 min-h-screen bg-[#0f0f0f] text-zinc-300");
  const entry = sources.find((f) => f.is_entry);
  if (!entry) throw new Error("Mark one file as the entry file first.");

  const files = new Map(sources.map((f) => [f.path, String(f.source)]));
  if (demo) files.set("__demo.tsx", demo);
  files.set("__main.tsx", `import * as React from "react";
import { createRoot } from "react-dom/client";
import * as Module from "./${demo ? "__demo.tsx" : entry.path}";
const Component = Module.default || Object.values(Module).find((v) => typeof v === "function");
document.addEventListener("click", (e) => (e.target as Element).closest("a") && e.preventDefault());
createRoot(document.getElementById("root")!).render(<Component />);
`);

  const result = await esbuild.build({
    entryPoints: ["__main.tsx"],
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    target: "es2020",
    charset: "utf8",
    logLevel: "silent",
    plugins: [virtualFiles(files)],
  });

  const css = sources.filter((f) => f.path.endsWith(".css")).map((f) => f.source).join("\n");
  const marker = Buffer.from(JSON.stringify({ demo, body_class: bodyClass }), "utf8").toString("base64");
  const html = [
    "<!doctype html>",
    `<!-- generated-preview:v1 ${marker} -->`,
    '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<script src="https://cdn.tailwindcss.com/3.4.17"></script>',
    `<script src="${CDN}/react@18.3.1/umd/react.production.min.js"></script>`,
    `<script src="${CDN}/react-dom@18.3.1/umd/react-dom.production.min.js"></script>`,
    css ? `<style type="text/tailwindcss">${css.replace(/<\/(style)/gi, "<\\/$1")}</style>` : "",
    `</head><body class="${bodyClass.replace(/["<>&]/g, "")}"><div id="root"></div>`,
    `<script>${escapeScript(result.outputFiles[0].text)}</script></body></html>`,
  ].join("\n");

  if (html.length > MAX_PREVIEW_CHARS) throw new Error(`Generated preview exceeds ${MAX_PREVIEW_CHARS} characters.`);
  return html;
}

// Plain HTML/CSS/JS: inlines stylesheets and scripts, bundling module imports between the component's files.
// https: imports stay as they are; anything else must be a file of the component.
async function bundleModule(files, code, from) {
  const result = await esbuild.build({
    stdin: { contents: code, sourcefile: from, loader: "js" },
    bundle: true,
    write: false,
    format: "esm",
    target: "es2022",
    charset: "utf8",
    logLevel: "silent",
    plugins: [{
      name: "component-files",
      setup(build) {
        build.onResolve({ filter: /.*/ }, (args) => {
          if (/^https:\/\//.test(args.path)) {
            return PREVIEW_CSP.includes(`https://${new URL(args.path).host}`)
              ? { path: args.path, external: true }
              : { errors: [{ text: `"${args.path}" is blocked by the preview CSP. Use https://cdn.jsdelivr.net/npm/...` }] };
          }
          const importer = args.namespace === "file-row" ? args.importer : from;
          const base = join(importer, args.path);
          const found = /^[./]/.test(args.path) && ["", ".js", "/index.js"].map((e) => base + e).find((p) => files.has(p));
          return found
            ? { path: found, namespace: "file-row" }
            : { errors: [{ text: `"${args.path}" (imported by ${importer}) is not a file of this component.` }] };
        });
        build.onLoad({ filter: /.*/, namespace: "file-row" }, (args) => ({
          contents: files.get(args.path),
          loader: args.path.endsWith(".json") ? "json" : "js",
        }));
      },
    }],
  });
  return escapeScript(result.outputFiles[0].text);
}

export async function buildHtmlPreview(sources) {
  const entry = sources.find((f) => f.is_entry && /\.html?$/i.test(f.path)) || sources.find((f) => /\.html?$/i.test(f.path));
  if (!entry) throw new Error("HTML / CSS / JS needs an .html file, marked as the entry.");
  const files = new Map(sources.map((f) => [f.path, String(f.source)]));
  const local = (ref) => (/^([a-z]+:|\/\/)/i.test(ref) ? null : join(entry.path, ref.split(/[?#]/)[0]));
  const read = (ref) => {
    const path = local(ref);
    if (path !== null && !files.has(path)) throw new Error(`${entry.path} links "${ref}", which is not a file of this component.`);
    return path;
  };

  let html = String(entry.source).replace(/<link\b[^>]*>/gi, (tag) => {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const path = read(href);
    return path === null ? tag : `<style>${files.get(path).replace(/<\/(style)/gi, "<\\/$1")}</style>`;
  });

  const parts = [];
  const deferred = []; // inline scripts cannot defer, so these move to the end of the body
  let last = 0;
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [tag, attrs, body] = match;
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    const isModule = /\btype\s*=\s*["']?module\b/i.test(attrs);
    const path = src ? read(src) : null;
    if (src ? path === null : !isModule) continue;
    const code = src ? files.get(path) : body;
    const out = isModule
      ? `<script type="module">${await bundleModule(files, code, src ? path : entry.path)}</script>`
      : `<script>${escapeScript(code)}</script>`;
    const late = !isModule && src && /(^|\s)defer(\s|=|$)/i.test(attrs.replace(/("|')[\s\S]*?\1/g, ""));
    if (late) deferred.push(out);
    parts.push(html.slice(last, match.index), late ? "" : out);
    last = match.index + tag.length;
  }
  html = parts.join("") + html.slice(last);
  if (deferred.length) {
    const end = html.search(/<\/body>(?![\s\S]*<\/body>)/i);
    const at = end < 0 ? html.length : end;
    html = html.slice(0, at) + deferred.join("") + html.slice(at);
  }

  const marker = `<!-- generated-preview:v1 ${Buffer.from("{}").toString("base64")} -->`;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${marker}`) : `<!doctype html><html><head>${marker}</head><body>${html}</body></html>`;
  if (html.length > MAX_PREVIEW_CHARS) throw new Error(`Generated preview exceeds ${MAX_PREVIEW_CHARS} characters.`);
  return html;
}

export const buildPreview = (format, sources, options = {}) =>
  (format === "html_css_js" ? buildHtmlPreview(sources) : buildPreviewHtml(sources, options));
