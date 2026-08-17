// Removes the "האתר נבנה ועוצב ע"י [iconiq]" agency credit from the footer of every page.
// It is an Elementor container (elementor-element-19cb8f45) holding a heading widget and an
// image widget linking to iconiqmedia.co.il. Nested divs mean the closing tag has to be found
// by matching depth, not by regex.
import { readdirSync, statSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'public';
const MARKER = 'elementor-element-19cb8f45';

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

// Walks <div>/</div> pairs from `start` and returns the index just past the matching close.
const endOfDiv = (html, start) => {
  const tag = /<\/?div\b[^>]*>/gi;
  tag.lastIndex = start;
  let depth = 0;
  for (let m; (m = tag.exec(html)); ) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return -1;
};

let changed = 0;
const failures = [];
for (const file of walk(ROOT).filter((p) => p.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  const marker = html.indexOf(MARKER);
  if (marker === -1) continue;

  const open = html.lastIndexOf('<div', marker);
  const close = endOfDiv(html, open);
  if (open === -1 || close === -1) {
    failures.push(`${file}: could not find container bounds`);
    continue;
  }
  const block = html.slice(open, close);
  // Refuse to cut anything that is not the credit block, so a markup surprise cannot eat the footer.
  if (!block.includes('iconiqmedia.co.il') || !block.includes('האתר נבנה ועוצב') || block.length > 4000) {
    failures.push(`${file}: block did not look like the credit (${block.length} bytes)`);
    continue;
  }
  writeFileSync(file, html.slice(0, open) + html.slice(close));
  changed++;
}

console.log(`removed the credit block from ${changed} page(s)`);
for (const f of failures) console.log(`  SKIPPED ${f}`);

// The logo was only ever used by that block.
const logo = join(ROOT, 'wp-content/uploads/external/Layer-2-1.webp');
const stillUsed = walk(ROOT)
  .filter((p) => /\.(html|css|js)$/.test(p))
  .some((p) => readFileSync(p, 'utf8').includes('Layer-2-1.webp'));
if (!stillUsed && existsSync(logo)) {
  rmSync(logo);
  console.log('deleted the now-unreferenced logo file');
} else if (stillUsed) {
  console.log('logo still referenced somewhere — left in place');
}

const leftover = walk(ROOT)
  .filter((p) => /\.(html|css|js)$/.test(p))
  .filter((p) => /iconiqmedia|האתר נבנה ועוצב/.test(readFileSync(p, 'utf8')));
console.log(leftover.length ? `WARNING: ${leftover.length} file(s) still mention the credit` : 'clean: no references remain');
if (failures.length) process.exitCode = 1;
