#!/usr/bin/env node
// =============================================================================
// scripts/seo-check.mjs
// Zero-dependency SEO regression check for Belal Amr Mohamed's portfolio.
//
//   npm run seo:check
//   BASE_URL=https://my-preview.vercel.app npm run seo:check
//
// Requires Node 18+ (built-in fetch).
// =============================================================================

const BASE_URL = (process.env.BASE_URL || "https://belal-amr.vercel.app").replace(/\/+$/, "");

const INDEXABLE_PAGES = [
  "/",
  "/websites",
  "/apps-tools",
  "/graphic-designs",
  "/ui-components",
  "/videos",
];

const NOINDEX_PAGES = [
  "/admin",
  "/offline",
];

const FORBIDDEN_LOC_PATTERNS = [
  "/admin",
  "/offline",
  ".html",
];

let passCount = 0;
let failCount = 0;
const failures = [];

function pass(label) {
  passCount++;
  console.log(`  \u2713 ${label}`);
}

function fail(label, detail) {
  failCount++;
  const line = detail ? `${label} — ${detail}` : label;
  failures.push(line);
  console.log(`  \u2717 ${line}`);
}

async function get(path) {
  const url = path.startsWith("http") ? path : `${BASE_URL}${path}`;
  try {
    const res = await fetch(url, { redirect: "manual" });
    const text = await res.text().catch(() => "");
    return { ok: res.ok, status: res.status, headers: res.headers, text, url };
  } catch (err) {
    return { ok: false, status: 0, headers: new Headers(), text: "", url, error: err.message };
  }
}

function hasMetaRobots(html, expectedSubstrings) {
  const match = html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i);
  if (!match) return false;
  const content = match[1].toLowerCase();
  return expectedSubstrings.every((s) => content.includes(s));
}

function hasCanonical(html) {
  return /<link\s+rel=["']canonical["']\s+href=["'][^"']+["']/i.test(html);
}

function hasDescription(html) {
  return /<meta\s+name=["']description["']\s+content=["'][^"']+["']/i.test(html);
}

function extractLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

async function checkRobotsTxt() {
  console.log("\n[1] robots.txt");
  const { ok, text, status } = await get("/robots.txt");
  if (!ok) return fail("robots.txt reachable", `HTTP ${status}`);
  pass("robots.txt reachable");

  if (/^Sitemap:\s*\S+/im.test(text)) pass("robots.txt has a Sitemap: line");
  else fail("robots.txt has a Sitemap: line", "not found");

  if (/^Disallow:\s*\/admin\b/im.test(text)) pass("robots.txt disallows /admin");
  else fail("robots.txt disallows /admin", "missing Disallow: /admin");
}

let sitemapLocs = [];

async function checkSitemap() {
  console.log("\n[2] sitemap.xml");
  const res = await get("/sitemap.xml");
  if (!res.ok) return fail("/sitemap.xml reachable", `HTTP ${res.status}`);
  pass("/sitemap.xml reachable");

  if (/<urlset[\s>]/i.test(res.text)) pass("/sitemap.xml is a <urlset>");
  else fail("/sitemap.xml is a <urlset>", "root element not found");

  sitemapLocs = extractLocs(res.text);
  if (sitemapLocs.length >= INDEXABLE_PAGES.length) {
    pass(`sitemap.xml lists ${sitemapLocs.length} URL(s)`);
  } else {
    fail("sitemap.xml lists all top-level pages", `only ${sitemapLocs.length} URL(s) found`);
  }

  const offenders = sitemapLocs.filter((loc) =>
    FORBIDDEN_LOC_PATTERNS.some((pat) => loc.includes(pat)),
  );
  if (offenders.length) fail("no forbidden URL in sitemap.xml", offenders.slice(0, 5).join(", "));
  else pass("no forbidden URL (/admin, /offline, .html) in sitemap.xml");
}

async function checkIndexablePages() {
  console.log("\n[3] Indexable pages (title, description, canonical, HTTP 200)");
  for (const path of INDEXABLE_PAGES) {
    const res = await get(path);
    if (!res.ok) {
      fail(`${path} returns 200`, `HTTP ${res.status}`);
      continue;
    }
    pass(`${path} returns 200`);

    if (/<title>[^<]+<\/title>/i.test(res.text)) pass(`${path} has <title>`);
    else fail(`${path} has <title>`);

    if (hasDescription(res.text)) pass(`${path} has <meta name="description">`);
    else fail(`${path} has <meta name="description">`);

    if (hasCanonical(res.text)) pass(`${path} has <link rel="canonical">`);
    else fail(`${path} has <link rel="canonical">`);
  }
}

async function checkHomeMetaAndStructuredData() {
  console.log("\n[4] Home page Open Graph, Twitter image & JSON-LD");
  const res = await get("/");
  if (!res.ok) return fail("/ reachable", `HTTP ${res.status}`);

  const twitterMatch = res.text.match(/<meta\s+name=["']twitter:image["']\s+content=["']([^"']+)["']/i);
  if (!twitterMatch) {
    fail("home has twitter:image");
  } else {
    const imgRes = await get(twitterMatch[1]);
    if (imgRes.ok) pass(`twitter:image reachable (${twitterMatch[1]})`);
    else fail("twitter:image reachable", `HTTP ${imgRes.status} for ${twitterMatch[1]}`);
  }

  const ldBlocks = [...res.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!ldBlocks.length) {
    fail("home has JSON-LD");
  } else {
    const allValid = ldBlocks.every((b) => {
      try { JSON.parse(b[1]); return true; } catch { return false; }
    });
    if (allValid) pass(`home has ${ldBlocks.length} valid JSON-LD block(s)`);
    else fail("home JSON-LD blocks parse cleanly");
  }
}

async function checkNoindexPages() {
  console.log("\n[5] noindex pages");
  for (const path of NOINDEX_PAGES) {
    const res = await get(path);
    if (!res.ok) {
      if (res.status >= 500) fail(`${path} does not 5xx`, `HTTP ${res.status}`);
      else pass(`${path} reachable (HTTP ${res.status}, not a server error)`);
      continue;
    }
    if (hasMetaRobots(res.text, ["noindex"])) pass(`${path} has noindex robots meta`);
    else fail(`${path} has noindex robots meta`, "missing or not noindex");
  }
}

async function checkSampleDetailPage() {
  console.log("\n[6] Sample work detail page from sitemap");
  const detailLoc = sitemapLocs.find((loc) => {
    const pathname = loc.replace(BASE_URL, "") || "/";
    return !INDEXABLE_PAGES.includes(pathname) && pathname.split("/").filter(Boolean).length === 2;
  });
  if (!detailLoc) {
    console.log("  - no detail page URL found in sitemap.xml (skipped)");
    return;
  }
  const res = await get(detailLoc.replace(BASE_URL, ""));
  if (!res.ok) return fail(`detail page reachable: ${detailLoc}`, `HTTP ${res.status}`);
  pass(`detail page reachable: ${detailLoc}`);
  if (hasCanonical(res.text)) pass("detail page has <link rel=\"canonical\">");
  else fail("detail page has <link rel=\"canonical\">");
}

async function main() {
  console.log(`SEO check against ${BASE_URL}`);

  await checkRobotsTxt();
  await checkSitemap();
  await checkIndexablePages();
  await checkHomeMetaAndStructuredData();
  await checkNoindexPages();
  await checkSampleDetailPage();

  console.log(`\n${"=".repeat(60)}`);
  console.log(`${passCount} passed, ${failCount} failed`);
  if (failCount > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log("All SEO checks passed.");
  }
}

main().catch((err) => {
  console.error("seo-check crashed:", err);
  process.exitCode = 1;
});
