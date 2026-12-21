#!/usr/bin/env node
// Fails the build when a URL in the LIVE sitemap would stop existing after this
// deploy, with no redirect row to catch it.
//
// Why: slugs come from name + city + date, so a sheet edit, a duplicate removal
// or a page-shape change silently kills a URL that Google already has. Search
// Console reported "Not found (404)" on 2026-12-20 for six such URLs (a province
// year page missed in the 2026-10-15 redirect batch, two removed shops, a Kingston
// show whose date changed, and a duplicate show page that lived for one day).
// src/data/redirects.json is the fix each time; this check makes sure we notice.
//
// Usage: node scripts/check-dropped-urls.mjs [--dist dist] [--sitemap URL|FILE] [--warn-only]
// Exit 1 when URLs would drop (unless --warn-only). If the live sitemap can't be
// read (site down, first deploy), it warns and exits 0: no baseline, nothing to compare.
import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const DIST = arg('--dist', 'dist');
const SITEMAP = arg('--sitemap', 'https://sportscardsnearme.ca/sitemap-index.xml');
const WARN_ONLY = args.includes('--warn-only');

async function load(src) {
  if (/^https?:\/\//.test(src)) {
    const res = await fetch(src, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`${src} answered HTTP ${res.status}`);
    return res.text();
  }
  return readFileSync(src, 'utf8');
}

const locs = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);

async function liveUrls() {
  const urls = [];
  const queue = [SITEMAP];
  const seen = new Set();
  while (queue.length) {
    const src = queue.shift();
    if (seen.has(src)) continue;
    seen.add(src);
    const xml = await load(src);
    for (const loc of locs(xml)) {
      if (/<sitemapindex/.test(xml)) {
        // A local fixture index may point at the live host; map it to the sibling file.
        queue.push(/^https?:\/\//.test(src) ? loc : join(src, '..', new URL(loc).pathname));
      } else {
        urls.push(loc);
      }
    }
  }
  return urls;
}

function builtPath(url) {
  const path = decodeURIComponent(new URL(url).pathname);
  const candidates = path.endsWith('/')
    ? [join(DIST, path, 'index.html')]
    : [join(DIST, path), join(DIST, path, 'index.html'), join(DIST, `${path}.html`)];
  return candidates.some((p) => existsSync(p));
}

let urls;
try {
  urls = await liveUrls();
} catch (err) {
  console.warn(`::warning::check-dropped-urls: could not read the live sitemap (${err.message}); skipping.`);
  process.exit(0);
}
if (!existsSync(DIST)) {
  console.error(`check-dropped-urls: ${DIST}/ does not exist; run the build first.`);
  process.exit(1);
}

const dropped = urls.filter((u) => !builtPath(u));
console.log(`check-dropped-urls: ${urls.length} live sitemap URLs, ${dropped.length} would disappear.`);
if (dropped.length === 0) process.exit(0);

const lines = dropped.map((u) => `  ${new URL(u).pathname}`);
const help =
  'Each of these is in the live sitemap (so Google has it) but this build has no page or ' +
  'redirect for it. Add a row to src/data/redirects.json pointing it at the page that ' +
  'replaced it (renamed show or shop), or at its city / province page (removed shop or show).';
console.log(lines.join('\n'));
const level = WARN_ONLY ? 'warning' : 'error';
console.log(`::${level}::${dropped.length} published URL(s) would 404 after this deploy. ${help}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### ${dropped.length} published URL(s) would 404\n\n${help}\n\n${dropped.map((u) => `- \`${new URL(u).pathname}\``).join('\n')}\n`,
  );
}
process.exit(WARN_ONLY ? 0 : 1);
