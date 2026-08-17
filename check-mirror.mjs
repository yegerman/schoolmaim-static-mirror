// Audits the mirror: every local reference in the HTML/CSS must resolve to a file on disk.
// Reports anything missing, plus a summary of the external hosts the pages still depend on.
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';

const ROOT = 'public';

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

const files = walk(ROOT);
const pages = files.filter((p) => /\.(html|css)$/i.test(p));

// href/src/srcset/url() targets, plus <video src> and poster attributes.
const REF_RE = /(?:href|src|poster|data-src)\s*=\s*["']([^"']+)["']|url\(\s*["']?([^"')]+)["']?\s*\)|srcset\s*=\s*["']([^"']+)["']/gi;

const missing = new Map(); // ref -> [referrers]
const external = new Map(); // host -> count
let checked = 0;

for (const page of pages) {
  const text = readFileSync(page, 'utf8');
  for (const m of text.matchAll(REF_RE)) {
    const raw = m[1] ?? m[2] ?? m[3];
    if (!raw) continue;
    // srcset is a comma-separated list of "url descriptor" pairs
    const candidates = m[3] ? raw.split(',').map((s) => s.trim().split(/\s+/)[0]) : [raw];
    for (const c of candidates) {
      if (!c || /^(data:|mailto:|tel:|javascript:|#|whatsapp:)/i.test(c)) continue;
      if (/^(https?:)?\/\//i.test(c)) {
        try {
          const host = new URL(c.startsWith('//') ? `https:${c}` : c).host;
          if (host !== 'schoolmaim.co.il' && host !== 'www.schoolmaim.co.il') {
            external.set(host, (external.get(host) ?? 0) + 1);
            continue;
          }
          // absolute self-reference: check the path resolves locally too
          const p = decodeURIComponent(new URL(c).pathname);
          const target = p.endsWith('/') ? join(ROOT, p, 'index.html') : join(ROOT, p);
          checked++;
          if (!existsSync(target)) push(missing, c, page);
        } catch {
          /* malformed URL in the source HTML; ignore */
        }
        continue;
      }
      const clean = decodeURIComponent(c.split('#')[0].split('?')[0]);
      if (!clean) continue;
      const base = clean.startsWith('/') ? join(ROOT, clean) : resolve(dirname(page), clean);
      const target = clean.endsWith('/') || !basename(base).includes('.') ? join(base, 'index.html') : base;
      checked++;
      if (!existsSync(target)) push(missing, c, page);
    }
  }
}

function push(map, k, v) {
  (map.get(k) ?? map.set(k, []).get(k)).push(v);
}

console.log(`pages+stylesheets scanned: ${pages.length}`);
console.log(`local references checked:  ${checked}`);
console.log(`total files in mirror:     ${files.length}`);
console.log(`\nexternal hosts still referenced:`);
for (const [h, n] of [...external].sort((a, b) => b[1] - a[1])) console.log(`  ${n.toString().padStart(4)}  ${h}`);

if (missing.size === 0) {
  console.log('\nOK: every local reference resolves.');
} else {
  console.log(`\nMISSING (${missing.size} distinct refs):`);
  for (const [ref, referrers] of [...missing].slice(0, 40)) {
    console.log(`  ${ref}\n      <- ${referrers.length} file(s), e.g. ${referrers[0]}`);
  }
  process.exitCode = 1;
}
