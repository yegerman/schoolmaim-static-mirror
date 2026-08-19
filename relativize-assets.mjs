// Elementor stores media URLs (background videos, lightbox images) as ABSOLUTE
// https://schoolmaim.co.il/wp-content/... inside JSON-encoded data-* attributes. Left alone,
// the mirror fetches those assets from the live server rather than from itself — so a preview
// deploy depends on the host that is being switched off, and local copies are never used.
//
// Rewrite asset URLs to root-relative. Page-level absolutes (canonical, og:url, JSON-LD @id)
// are deliberately left alone: they must stay absolute for SEO, and the domain is not changing.
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'public';
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

let files = 0, hits = 0;
for (const f of walk(ROOT).filter((p) => /\.(html|css)$/i.test(p))) {
  const before = readFileSync(f, 'utf8');
  const after = before
    // JSON-escaped form inside data-settings: https:\/\/schoolmaim.co.il\/wp-content\/...
    .replace(/https:\\\/\\\/(?:www\.)?schoolmaim\.co\.il(\\\/wp-(?:content|includes)\\\/)/g, '$1')
    // plain form in markup and CSS
    .replace(/https:\/\/(?:www\.)?schoolmaim\.co\.il(\/wp-(?:content|includes)\/)/g, '$1');
  if (after !== before) {
    hits += (before.match(/schoolmaim\.co\.il\\?\/wp-(content|includes)/g) || []).length;
    writeFileSync(f, after);
    files++;
  }
}
console.log(`rewrote ${hits} absolute asset URLs across ${files} file(s)`);

const left = walk(ROOT)
  .filter((p) => /\.(html|css)$/i.test(p))
  .filter((p) => /schoolmaim\.co\.il\\?\/wp-(content|includes)/.test(readFileSync(p, 'utf8')));
console.log(left.length ? `WARNING: ${left.length} file(s) still fetch assets from the live host` : 'clean: no asset now loads from the live host');
