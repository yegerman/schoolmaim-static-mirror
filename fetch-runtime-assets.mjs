// Elementor requests a lot of its frontend as webpack chunks AT RUNTIME —
// lightbox.<hash>.bundle.min.js, nav-menu.*, gallery.*, dialog.min.js, conditional CSS, etc.
// Those URLs appear nowhere in the HTML, so wget never fetched them, and the mirror was
// quietly loading them from the live server via Elementor's absolute assets URL. Once that
// server is switched off (or the domain points at Vercel) they 404 and the lightbox, gallery,
// nav menu and contact buttons stop working.
//
// This drives a real browser over every page on the LIVE site, records every asset it actually
// requests, and downloads whatever is missing from the mirror.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import puppeteer from 'puppeteer';

const ROOT = 'public';
const urls = readFileSync('urls.txt', 'utf8').trim().split('\n');
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

const wanted = new Map(); // pathname -> full url

for (const [i, url] of urls.entries()) {
  const page = await browser.newPage();
  page.on('request', (r) => {
    const u = r.url();
    if (!/^https:\/\/(www\.)?schoolmaim\.co\.il\/wp-(content|includes)\//.test(u)) return;
    wanted.set(decodeURIComponent(new URL(u).pathname), u);
  });
  try {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 120000 });
    // scroll so viewport-triggered widgets load their chunks too
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
    });
    await new Promise((r) => setTimeout(r, 1200));
  } catch (e) {
    console.log(`  (${decodeURIComponent(new URL(url).pathname)}: ${e.message.slice(0, 60)})`);
  }
  await page.close();
  if ((i + 1) % 10 === 0) console.log(`  ...${i + 1}/${urls.length} pages, ${wanted.size} assets seen`);
}
await browser.close();

console.log(`\n${wanted.size} distinct assets requested at runtime`);
// Files we deliberately replaced in the mirror. The live site still references the originals,
// so without this the crawl happily re-downloads a 523MB .mov over its compressed replacement.
const REPLACED = [/\/2026\/06\/.*\.mov$/];
const missing = [...wanted]
  .filter(([p]) => !REPLACED.some((re) => re.test(p)))
  .filter(([p]) => !existsSync(join(ROOT, p.split('?')[0])));
console.log(`${missing.length} of them are missing from the mirror\n`);

let ok = 0;
const failed = [];
for (const [p, url] of missing) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const dest = join(ROOT, p.split('?')[0]);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    console.log(`  ok ${String(buf.length).padStart(8)}  ${p}`);
    ok++;
  } catch (e) {
    console.log(`  FAIL ${e.message}  ${p}`);
    failed.push(p);
  }
}
console.log(`\ndownloaded ${ok}, failed ${failed.length}`);
