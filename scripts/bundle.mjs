// Bundles & minifies CSS and JS entrypoints into public/dist/ using esbuild.
// Original files under public/css, public/js, and public/src remain untouched
// so local editing and unit tests keep working as-is.
//
// Also writes public/dist/manifest.json with 8-char content hashes and stamps
// matching `?v=<hash>` query strings on `/dist/*` references in public HTML files.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(PUBLIC_DIR, 'dist');

function hashContent(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
}

async function bundleCss(outName, entries) {
  const stdinContents = entries
    .map((rel) => `@import "${path.posix.join(rel)}";`)
    .join('\n');
  const result = await esbuild.build({
    stdin: {
      contents: stdinContents,
      resolveDir: PUBLIC_DIR,
      loader: 'css',
      sourcefile: `${outName}.entry.css`,
    },
    bundle: true,
    minify: true,
    write: false,
    external: ['../images/*', 'https://*', 'http://*'],
    logLevel: 'warning',
  });
  const code = result.outputFiles[0].contents;
  const outPath = path.join(DIST_DIR, outName);
  await fs.writeFile(outPath, code);
  return { name: outName, bytes: code.length, hash: hashContent(code) };
}

async function bundleClassicJs(outName, files) {
  const parts = [];
  for (const rel of files) {
    const src = await fs.readFile(path.join(PUBLIC_DIR, rel), 'utf8');
    // Separate classic scripts safely with a newline + semicolon guard
    parts.push(`/* ${rel} */\n${src}\n;`);
  }
  const combined = parts.join('\n');
  const transformed = await esbuild.transform(combined, {
    loader: 'js',
    minify: true,
    target: 'es2020',
  });
  const code = Buffer.from(transformed.code, 'utf8');
  const outPath = path.join(DIST_DIR, outName);
  await fs.writeFile(outPath, code);
  return { name: outName, bytes: code.length, hash: hashContent(code) };
}

async function bundleEsmEntry(outName, entryRelOrCode, { isVirtual = false } = {}) {
  const options = {
    bundle: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    write: false,
    logLevel: 'warning',
  };
  if (isVirtual) {
    options.stdin = {
      contents: entryRelOrCode,
      resolveDir: PUBLIC_DIR,
      loader: 'js',
      sourcefile: `${outName}.entry.js`,
    };
  } else {
    options.entryPoints = [path.join(PUBLIC_DIR, entryRelOrCode)];
  }
  const result = await esbuild.build(options);
  const code = result.outputFiles[0].contents;
  const outPath = path.join(DIST_DIR, outName);
  await fs.writeFile(outPath, code);
  return { name: outName, bytes: code.length, hash: hashContent(code) };
}

async function stampHtmlFiles(manifest) {
  const htmlFiles = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'dist' || entry.name === 'src' || entry.name === 'screenshots') continue;
        await walk(full);
      } else if (entry.name.endsWith('.html')) {
        htmlFiles.push(full);
      }
    }
  }
  await walk(PUBLIC_DIR);

  const re = /\/dist\/([a-zA-Z0-9._-]+\.(?:css|js))(?:\?v=[a-f0-9]+)?/g;
  let updated = 0;
  for (const file of htmlFiles) {
    const original = await fs.readFile(file, 'utf8');
    const next = original.replace(re, (match, name) => {
      const entry = manifest[name];
      return entry ? `/dist/${name}?v=${entry.hash}` : match;
    });
    if (next !== original) {
      await fs.writeFile(file, next, 'utf8');
      updated++;
    }
  }
  return updated;
}

async function main() {
  await fs.mkdir(DIST_DIR, { recursive: true });

  const results = await Promise.all([
    // CSS bundles (resolves local @import url("site-header.css") inline)
    bundleCss('home.css', [
      'css/vendor.css',
      'js/vendor/lenis-1.3.32.css',
      'css/styles.css',
      'css/category-pages.css',
      'src/components/ai-agent/ai-agent.css',
      'src/components/notifications/notifications.css',
    ]),
    bundleCss('site.css', [
      'css/vendor.css',
      'css/styles.css',
      'css/category-pages.css',
    ]),
    bundleCss('admin.css', [
      'css/site-header.css',
      'css/admin-dashboard.css',
    ]),

    // Classic global script bundles
    bundleClassicJs('site-core.js', [
      'js/plugins.js',
      'js/main.js',
      'js/site/nav.js',
    ]),
    bundleClassicJs('home-motion.js', [
      'js/vendor/gsap-3.15.1.min.js',
      'js/vendor/ScrollTrigger-3.15.1.min.js',
      'js/vendor/lenis-1.3.32.min.js',
      'js/home-motion.js',
    ]),

    // ES module bundles
    bundleEsmEntry(
      'home-app.js',
      [
        "import './js/site/i18n.js';",
        "import './js/portfolio.js';",
      ].join('\n'),
      { isVirtual: true },
    ),
    bundleEsmEntry('ai-agent.js', 'js/ai-agent-bootstrap.js'),
    bundleEsmEntry('category-page.js', 'js/site/category-page.js'),
    bundleEsmEntry('graphics-page.js', 'js/site/graphics-page.js'),
    bundleEsmEntry('videos-page.js', 'js/site/videos-page.js'),
    bundleEsmEntry('components-page.js', 'js/site/components-page.js'),
    bundleEsmEntry('detail-page.js', 'js/site/detail-page.js'),
    bundleEsmEntry('component-view.js', 'js/site/component-view.js'),
    bundleEsmEntry('admin-app.js', 'js/admin-app.js'),
  ]);

  const manifest = {};
  let totalBytes = 0;
  for (const item of results) {
    manifest[item.name] = { hash: item.hash, bytes: item.bytes };
    totalBytes += item.bytes;
    console.log(`  dist/${item.name.padEnd(20)} ${(item.bytes / 1024).toFixed(1).padStart(6)} KB  v=${item.hash}`);
  }
  await fs.writeFile(path.join(DIST_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const stamped = await stampHtmlFiles(manifest);
  console.log(`Bundled ${results.length} assets (${(totalBytes / 1024).toFixed(1)} KB total). Stamped ${stamped} HTML file(s).`);
}

main().catch((err) => {
  console.error('Bundle failed:', err);
  process.exit(1);
});
