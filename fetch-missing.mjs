// Elementor stores lightbox/gallery/video URLs inside JSON-encoded data-* attributes, which wget's
// HTML parser never follows. This sweeps every wp-content/wp-includes URL in the mirror — including
// JSON-escaped ("\/") and \uXXXX-escaped forms — and downloads whatever is still missing locally.
// Re-run until it reports 0 missing.
import { readdirSync, statSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';

const ROOT = 'public';
const ORIGIN = 'https://schoolmaim.co.il';

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

const refs = new Set();
for (const f of walk(ROOT).filter((p) => /\.(html|css|js)$/i.test(p))) {
  const text = readFileSync(f, 'utf8')
    .replace(/\\\//g, '/')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  for (const m of text.matchAll(
    /(?:https?:\/\/(?:www\.)?schoolmaim\.co\.il)?\/wp-(?:content|includes)\/[^"'\s)&\\]+/g,
  )) {
    refs.add(m[0]);
  }
}

const missing = [];
for (const ref of refs) {
  const path = decodeURIComponent(ref.replace(/^https?:\/\/(www\.)?schoolmaim\.co\.il/, '').split('?')[0]);
  if (path.includes('*')) continue; // JS glob/regex literal, not a real URL
  if (!existsSync(join(ROOT, path))) missing.push(path);
}

console.log(`${refs.size} refs scanned, ${missing.length} missing locally`);

let ok = 0;
const failed = [];
for (const path of missing) {
  const url = ORIGIN + path.split('/').map(encodeURIComponent).join('/');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const dest = join(ROOT, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    console.log(`  ok   ${buf.length.toString().padStart(9)}  ${path}`);
    ok++;
  } catch (e) {
    console.log(`  FAIL ${e.message}  ${path}`);
    failed.push(path);
  }
}

console.log(`\ndownloaded ${ok}, failed ${failed.length}`);
if (failed.length) process.exitCode = 1;
