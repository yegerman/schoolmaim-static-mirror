// Post-processes the wget mirror in public/ into something a static host can serve:
//   1. Asset filenames carry wget's cache-buster query ("main.css?ver=7.0.4.css") -> strip it.
//   2. wget resolved every nav link through WordPress's /?p=N shortlinks, so the whole menu
//      points at "index.html%3Fp=979.html" duplicates instead of the real page directories.
//      Rewrite those to root-relative page URLs and delete the duplicates.
// Run once, after wget, before deploying. Idempotent.
import { readdirSync, statSync, renameSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';

const ROOT = 'public';
const TEXT_EXT = /\.(html|css|js|xml|txt|xsl)$/i;

// /?p=N -> real permalink path, resolved against the live site (curl -L url_effective).
const SHORTLINKS = {
  10: '%d7%a6%d7%95%d7%a8-%d7%a7%d7%a9%d7%a8',
  11: '%d7%94%d7%a1%d7%99%d7%a4%d7%95%d7%a8-%d7%a9%d7%9c%d7%99',
  12: '%d7%9e%d7%93%d7%99%d7%a0%d7%99%d7%95%d7%aa-%d7%a4%d7%a8%d7%98%d7%99%d7%95%d7%aa',
  13: '%d7%94%d7%a6%d7%94%d7%a8%d7%aa-%d7%a0%d7%92%d7%99%d7%a9%d7%95%d7%aa',
  14: '%d7%aa%d7%a7%d7%a0%d7%95%d7%9f-%d7%90%d7%aa%d7%a8',
  1441: '%d7%aa%d7%a7%d7%a0%d7%95%d7%9f-%d7%94%d7%94%d7%a8%d7%a9%d7%9e%d7%94',
  205: '%d7%94%d7%9e%d7%9c%d7%a6%d7%95%d7%aa',
  206: '%d7%9e%d7%90%d7%9e%d7%a8%d7%99%d7%9d',
  650: '%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%9c%d7%99%d7%9c%d7%93%d7%99%d7%9d',
  711: '%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%9c%d7%9e%d7%91%d7%95%d7%92%d7%a8%d7%99%d7%9d',
  749: '%d7%9e%d7%97%d7%99%d7%a8%d7%99%d7%9d',
  913: '%d7%9c%d7%a9%d7%97%d7%95%d7%aa-%d7%90%d7%9c-%d7%9e%d7%a2%d7%91%d7%a8-%d7%9c%d7%90%d7%95%d7%a4%d7%a7-%d7%94%d7%9e%d7%93%d7%a8%d7%99%d7%9a-%d7%94%d7%9e%d7%9c%d7%90-%d7%9c%d7%90%d7%99%d7%9e%d7%95%d7%a0',
  916: '%d7%9c%d7%a0%d7%a9%d7%95%d7%9d-%d7%9c%d7%a8%d7%95%d7%95%d7%97%d7%94-%d7%9e%d7%93%d7%95%d7%a2-%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%94%d7%99%d7%90-%d7%94%d7%a1%d7%a4%d7%95%d7%a8%d7%98-%d7%94%d7%9e%d7%95',
  919: '%d7%a9%d7%90%d7%9c%d7%aa-%d7%9e%d7%99%d7%9c%d7%99%d7%95%d7%9f-%d7%94%d7%93%d7%95%d7%9c%d7%a8-%d7%9b%d7%9e%d7%94-%d7%96%d7%9e%d7%9f-%d7%91%d7%90%d7%9e%d7%aa-%d7%9c%d7%95%d7%a7%d7%97-%d7%9c%d7%9c%d7%9e',
  922: '%d7%91%d7%99%d7%97%d7%93-%d7%90%d7%95-%d7%9c%d7%97%d7%95%d7%93-%d7%90%d7%99%d7%9a-%d7%9c%d7%91%d7%97%d7%95%d7%a8-%d7%91%d7%99%d7%9f-%d7%9c%d7%99%d7%9e%d7%95%d7%93-%d7%a9%d7%97%d7%99%d7%99%d7%94',
  925: '%d7%91%d7%99%d7%9f-%d7%93%d7%9e%d7%a2%d7%94-%d7%9c%d7%97%d7%99%d7%95%d7%9a-%d7%94%d7%9e%d7%93%d7%a8%d7%99%d7%9a-%d7%94%d7%a9%d7%9c%d7%9d-%d7%9c%d7%94%d7%aa%d7%9e%d7%95%d7%93%d7%93%d7%95%d7%aa-%d7%a2',
  928: '%d7%94%d7%9e%d7%93%d7%a8%d7%99%d7%9a-%d7%94%d7%9e%d7%a7%d7%99%d7%a3-%d7%9c%d7%94%d7%aa%d7%92%d7%91%d7%a8%d7%95%d7%aa-%d7%a2%d7%9c-%d7%a4%d7%97%d7%93-%d7%9e%d7%99%d7%9d-%d7%90%d7%a6%d7%9c-%d7%9e%d7%91',
  931: '%d7%91%d7%98%d7%95%d7%97%d7%99%d7%9d-%d7%91%d7%9e%d7%99%d7%9d-%d7%94%d7%9e%d7%93%d7%a8%d7%99%d7%9a-%d7%94%d7%9e%d7%a7%d7%99%d7%a3-%d7%9c%d7%91%d7%98%d7%99%d7%97%d7%95%d7%aa-%d7%99%d7%9c%d7%93%d7%99',
  934: '%d7%a1%d7%95%d7%93%d7%95%d7%aa-%d7%94%d7%99%d7%a1%d7%95%d7%93-%d7%94%d7%9e%d7%93%d7%a8%d7%99%d7%9a-%d7%94%d7%9e%d7%9c%d7%90-%d7%9c%d7%94%d7%a7%d7%a0%d7%99%d7%99%d7%aa-%d7%94%d7%a8%d7%92%d7%9c%d7%99',
  937: '%d7%a2%d7%95%d7%92%d7%9f-%d7%91%d7%9e%d7%99%d7%9d-%d7%9e%d7%93%d7%95%d7%a2-%d7%a1%d7%92%d7%a0%d7%95%d7%9f-%d7%94%d7%97%d7%96%d7%94-%d7%94%d7%95%d7%90-%d7%94%d7%91%d7%97%d7%99%d7%a8%d7%94-%d7%94%d7%a0',
  940: '%d7%91%d7%90%d7%99%d7%96%d7%94-%d7%92%d7%99%d7%9c-%d7%9b%d7%93%d7%90%d7%99-%d7%9c%d7%9c%d7%9e%d7%95%d7%93-%d7%9c%d7%a9%d7%97%d7%95%d7%aa',
  979: '%d7%92%d7%9c%d7%a8%d7%99%d7%94',
};

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

// --- 1. rename query-string assets, delete ?p= page duplicates -------------------
const renames = new Map(); // old basename -> new basename
let deleted = 0;
for (const p of walk(ROOT)) {
  const b = basename(p);
  if (!b.includes('?')) continue;
  if (/^index\.html\?p=\d+\.html$/.test(b)) {
    rmSync(p);
    deleted++;
    continue;
  }
  const nb = b.slice(0, b.indexOf('?'));
  renameSync(p, join(dirname(p), nb));
  renames.set(b, nb);
}
console.log(`renamed ${renames.size} assets, deleted ${deleted} shortlink duplicates`);

// --- 2. rewrite references in every text file -----------------------------------
// Verify each shortlink target actually exists before pointing links at it.
for (const [id, slug] of Object.entries(SHORTLINKS)) {
  const target = join(ROOT, decodeURIComponent(slug), 'index.html');
  try {
    statSync(target);
  } catch {
    throw new Error(`shortlink ${id} maps to missing page: ${target}`);
  }
}

const shortlinkRe = /(?:\.\.\/)*index\.html%3Fp=(\d+)\.html/g;
let touched = 0,
  linkFixes = 0,
  assetFixes = 0;

for (const p of walk(ROOT)) {
  if (!TEXT_EXT.test(p)) continue;
  const before = readFileSync(p, 'utf8');
  let s = before;

  s = s.replace(shortlinkRe, (m, id) => {
    const slug = SHORTLINKS[id];
    if (!slug) return m; // unknown id: leave it rather than break the link silently
    linkFixes++;
    return `/${slug}/`;
  });

  for (const [old, nb] of renames) {
    for (const variant of [old.replace('?', '%3F'), old]) {
      if (!s.includes(variant)) continue;
      assetFixes += s.split(variant).length - 1;
      s = s.split(variant).join(nb);
    }
  }

  if (s !== before) {
    writeFileSync(p, s);
    touched++;
  }
}
console.log(`rewrote ${touched} files: ${linkFixes} nav links, ${assetFixes} asset refs`);

// --- 3. assert nothing query-shaped survived -------------------------------------
const leftover = walk(ROOT).filter((p) => basename(p).includes('?'));
if (leftover.length) throw new Error(`still have query filenames: ${leftover.slice(0, 5)}`);
const stillRef = walk(ROOT)
  .filter((p) => TEXT_EXT.test(p))
  .filter((p) => /%3F(ver|p)=/.test(readFileSync(p, 'utf8')));
console.log(
  stillRef.length ? `WARNING: ${stillRef.length} files still contain %3Fver=/%3Fp=` : 'clean: no %3F refs remain',
);
