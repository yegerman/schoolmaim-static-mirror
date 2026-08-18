// Links public/wp-content/site-fixes.css from every page, last in <head> so it wins over
// Elementor's own stylesheets. Idempotent: re-running does not add a second <link>.
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'public';
const LINK = '<link rel="stylesheet" href="/wp-content/site-fixes.css" />';

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

let added = 0, already = 0, noHead = 0;
for (const file of walk(ROOT).filter((p) => p.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  if (html.includes('site-fixes.css')) { already++; continue; }
  const i = html.indexOf('</head>');
  if (i === -1) { noHead++; continue; }
  writeFileSync(file, html.slice(0, i) + LINK + '\n' + html.slice(i));
  added++;
}
console.log(`linked on ${added} page(s); ${already} already had it; ${noHead} without <head>`);
