// Generates one static HTML page per published work item at:
//   public/<segment>/<slug>/index.html
//
// Each generated page carries real <title>, description, canonical URL, Open Graph,
// and Twitter Card tags, plus initial static markup enhanced by js/site/detail-page.js.
// Newly published items not yet rebuilt are served by the /work-detail.html rewrite.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_TO_SEGMENT, isValidSlug, escapeHtml } from '../public/js/site/item-path.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SITE_ORIGIN = (process.env.SITE_URL || 'https://belal-amr.vercel.app').replace(/\/+$/, '');
const MARKER = '<!-- generated-work-detail -->';
const STRICT = process.argv.includes('--strict');

const TYPE_LABELS = Object.freeze({
  website: 'Websites',
  app_tool: 'Apps & Tools',
  graphic_case: 'Graphic Designs',
  ui_component: 'UI Components',
  edited_video: 'Videos',
});

async function resolveSupabaseConfig() {
  const envUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const envKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (envUrl && envKey) return { supabaseUrl: envUrl.replace(/\/+$/, ''), publishableKey: envKey };

  const cfgText = await fs.readFile(path.join(PUBLIC_DIR, 'js', 'site-config.js'), 'utf8');
  const urlMatch = cfgText.match(/supabaseUrl\s*:\s*['"]([^'"]+)['"]/);
  const keyMatch = cfgText.match(/publishableKey\s*:\s*['"]([^'"]+)['"]/);
  if (!urlMatch || !keyMatch) throw new Error('Could not find Supabase URL / publishable key.');
  return { supabaseUrl: urlMatch[1].replace(/\/+$/, ''), publishableKey: keyMatch[1] };
}

function absoluteImage(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return `${SITE_ORIGIN}/images/thumbnail.jpg`;
  const trimmed = imageUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `${SITE_ORIGIN}/images/thumbnail.jpg`;
  return `${SITE_ORIGIN}/${trimmed.replace(/^\/+/, '')}`;
}

function renderHtml(work, segment, coverUrl) {
  const typeLabel = TYPE_LABELS[work.work_type] || 'Work';
  const url = `${SITE_ORIGIN}/${segment}/${work.slug}`;
  const title = `${work.title} | ${typeLabel} | Belal Amr`;
  const desc = (work.summary || `${work.title} by Belal Amr Mohamed.`).replace(/\s+/g, ' ').trim().slice(0, 200);
  const ogImage = absoluteImage(coverUrl);

  return `<!DOCTYPE html>
${MARKER}
<html class="no-js ss-preload" lang="en">
<head>
    <meta charset="utf-8">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(desc)}">
    <meta name="author" content="Belal Amr Mohamed">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="index, follow">
    <meta name="theme-color" content="#0088cc">
    <link rel="canonical" href="${escapeHtml(url)}">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700&family=DM+Serif+Display&family=DM+Serif+Text:ital@0;1&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&display=swap">
    <link rel="stylesheet" href="/dist/site.css">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
    <link rel="manifest" href="/site.webmanifest">
    <meta property="og:type" content="article">
    <meta property="og:url" content="${escapeHtml(url)}">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta property="og:image" content="${escapeHtml(ogImage)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(title)}">
    <meta name="twitter:description" content="${escapeHtml(desc)}">
</head>
<body id="top">
    <div id="preloader"><div id="loader"></div></div>
    <div class="s-pagewrap">
        <header data-site-header></header>
        <main class="s-page" id="workDetailMain" data-work-type="${escapeHtml(work.work_type)}" data-work-slug="${escapeHtml(work.slug)}">
            <div class="row">
                <div class="column lg-12">
                    <p id="detailBack" class="detail-back"><a href="/${escapeHtml(segment)}">&larr; Back to ${escapeHtml(typeLabel)}</a></p>
                    <p id="detailStatus" class="work-status" role="status" aria-live="polite" hidden></p>
                    <article id="workDetail" class="work-detail">
                        <header class="s-page__head detail-head">
                            ${work.category ? `<p class="detail-eyebrow">${escapeHtml(work.category)}</p>` : ''}
                            <h1>${escapeHtml(work.title)}</h1>
                            ${work.summary ? `<p class="detail-summary">${escapeHtml(work.summary)}</p>` : ''}
                        </header>
                    </article>
                </div>
            </div>
        </main>
        <footer data-site-footer></footer>
    </div>
    <script src="/dist/site-core.js" defer></script>
    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.js" defer></script>
    <script src="/js/site-config.js" defer></script>
    <script type="module" src="/dist/detail-page.js"></script>
    <script>
        if ('serviceWorker' in navigator) navigator.serviceWorker.register('/service-worker.js').catch(function () {});
    </script>
</body>
</html>
`;
}

async function fetchPublishedItems({ supabaseUrl, publishableKey }) {
  const endpoint = `${supabaseUrl}/rest/v1/portfolio_projects?select=id,title,summary,category,work_type,slug,status,is_published&is_published=eq.true&status=neq.archived&work_type=not.is.null&slug=not.is.null&order=sort_order.asc,created_at.desc`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Supabase responded ${res.status}: ${await res.text()}`);
  return res.json();
}

async function fetchCoverMap({ supabaseUrl, publishableKey }, ids) {
  if (!ids.length) return {};
  const list = ids.map(encodeURIComponent).join(',');
  const endpoint = `${supabaseUrl}/rest/v1/portfolio_assets?select=portfolio_project_id,role,bucket,storage_path,external_url,sort_order&portfolio_project_id=in.(${list})&media_kind=eq.image&order=sort_order.asc`;
  const res = await fetch(endpoint, {
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) return {};
  const rows = await res.json();
  const byProject = {};
  for (const a of rows) (byProject[a.portfolio_project_id] ||= []).push(a);
  const map = {};
  for (const [id, assets] of Object.entries(byProject)) {
    const hit = assets.find((a) => a.role === 'cover')
      || assets.find((a) => a.role === 'opengraph')
      || assets.find((a) => a.role === 'poster')
      || assets[0];
    if (!hit) continue;
    if (hit.external_url) map[id] = hit.external_url;
    else if (hit.storage_path && hit.bucket) {
      const encoded = hit.storage_path.split('/').map(encodeURIComponent).join('/');
      map[id] = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(hit.bucket)}/${encoded}`;
    }
  }
  return map;
}

async function cleanStalePages(segment, validSlugs) {
  const dir = path.join(PUBLIC_DIR, segment);
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return 0; }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (validSlugs.has(entry.name)) continue;
    const indexPath = path.join(dir, entry.name, 'index.html');
    try {
      const content = await fs.readFile(indexPath, 'utf8');
      if (content.includes(MARKER)) {
        await fs.rm(path.join(dir, entry.name), { recursive: true, force: true });
        removed += 1;
      }
    } catch { /* not a generated page */ }
  }
  return removed;
}

async function writeSitemap(itemUrls) {
  const today = new Date().toISOString().slice(0, 10);
  const entries = [
    { loc: `${SITE_ORIGIN}/`, lastmod: today, changefreq: 'weekly', priority: '1.0' },
    ...Object.values(TYPE_TO_SEGMENT).map((segment) => ({
      loc: `${SITE_ORIGIN}/${segment}`,
      lastmod: today,
      changefreq: 'weekly',
      priority: '0.8',
    })),
    ...itemUrls.map((item) => ({
      loc: `${SITE_ORIGIN}/${item.segment}/${item.slug}`,
      lastmod: item.lastmod || today,
      changefreq: 'monthly',
      priority: '0.7',
    })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
    .map(
      (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${escapeHtml(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n')}
</urlset>
`;
  await fs.writeFile(path.join(PUBLIC_DIR, 'sitemap.xml'), xml, 'utf8');
  return entries.length;
}

async function main() {
  const config = await resolveSupabaseConfig();
  let items;
  try {
    items = await fetchPublishedItems(config);
  } catch (error) {
    const msg = `build-item-pages: could not fetch published items (${error.message}).`;
    if (STRICT) { console.error(msg); process.exit(1); }
    console.warn(`${msg} Skipping static detail generation; /work-detail.html fallback remains active.`);
    return;
  }

  const keptBySegment = Object.fromEntries(Object.values(TYPE_TO_SEGMENT).map((s) => [s, new Set()]));
  const covers = await fetchCoverMap(config, items.map((i) => i.id));
  const sitemapItems = [];
  let written = 0;

  for (const item of items) {
    const segment = TYPE_TO_SEGMENT[item.work_type];
    if (!segment || !isValidSlug(item.slug)) continue;
    const outDir = path.join(PUBLIC_DIR, segment, item.slug);
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'index.html'), renderHtml(item, segment, covers[item.id] || null), 'utf8');
    keptBySegment[segment].add(item.slug);
    sitemapItems.push({ segment, slug: item.slug });
    written += 1;
  }

  let removed = 0;
  for (const [segment, slugs] of Object.entries(keptBySegment)) {
    removed += await cleanStalePages(segment, slugs);
  }

  const sitemapCount = await writeSitemap(sitemapItems);
  console.log(`build-item-pages: generated ${written} page(s), removed ${removed} stale page(s), wrote sitemap.xml (${sitemapCount} URL(s)).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
