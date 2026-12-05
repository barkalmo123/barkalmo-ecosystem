import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const sitemap = readFileSync(join(root, 'public/sitemap.xml'), 'utf8');
const robots = readFileSync(join(root, 'public/robots.txt'), 'utf8');
const home = readFileSync(join(root, 'index.html'), 'utf8');
const serviceRoot = join(root, 'public/services');
const serviceSlugs = readdirSync(serviceRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .filter(slug => {
    try { readFileSync(join(serviceRoot, slug, 'index.html'), 'utf8'); return true; }
    catch { return false; }
  });

function assertPublicSeo(html, label) {
  assert.match(html, /<title[^>]*>[^<]{3,}<\/title>/i, label + ': title');
  assert.match(html, /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{40,}["']/i, label + ': description');
  assert.match(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']https:\/\/barkalmo\.co\.ke\//i, label + ': canonical');
  assert.match(html, /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*index/i, label + ': indexable robots directive');
  assert.match(html, /<meta[^>]+property=["']og:title["']/i, label + ': Open Graph title');
  assert.match(html, /<script[^>]+type=["']application\/ld\+json["']/i, label + ': structured data');
}

test('public homepage has canonical, social, crawler and organization metadata', () => {
  assertPublicSeo(home, 'homepage');
  assert.match(home, /"@type":"Organization"/);
});

test('every public service landing page is indexable and represented in the sitemap', () => {
  assert.ok(serviceSlugs.length > 0, 'service landing pages must exist');
  for (const slug of serviceSlugs) {
    const html = readFileSync(join(serviceRoot, slug, 'index.html'), 'utf8');
    assertPublicSeo(html, slug);
    assert.ok(
      sitemap.includes(`https://barkalmo.co.ke/services/${slug}/`),
      `sitemap must include public service page: ${slug}`
    );
  }
});

test('robots.txt publishes the canonical sitemap and keeps account workspaces out of crawling', () => {
  assert.match(robots, /Sitemap:\s*https:\/\/barkalmo\.co\.ke\/sitemap\.xml/i);
  for (const privatePath of ['/login.html', '/create-account.html', '/employee-dashboard.html', '/hr-workspace.html']) {
    assert.ok(robots.includes(`Disallow: ${privatePath}`), `robots must disallow ${privatePath}`);
  }
});
