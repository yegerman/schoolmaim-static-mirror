// Loads representative pages of the LOCAL mirror in a real browser and reports 404s, JS errors,
// and any request escaping to the old host. This is what catches Elementor's runtime-loaded
// webpack chunks — no static scan of the HTML can see those, since JS builds their URLs.
// One page template per widget family is enough; the templates repeat across the 54 pages.
// Video bodies are aborted (check-mirror.mjs verifies those exist on disk) so Chrome stays light.
import puppeteer from 'puppeteer';

const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : [
  '/', '/%d7%92%d7%9c%d7%a8%d7%99%d7%94/', '/%d7%a6%d7%95%d7%a8-%d7%a7%d7%a9%d7%a8/',
  '/%d7%9e%d7%97%d7%99%d7%a8%d7%99%d7%9d/', '/%d7%94%d7%9e%d7%9c%d7%a6%d7%95%d7%aa/',
  '/%d7%9e%d7%90%d7%9e%d7%a8%d7%99%d7%9d/', '/%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%9c%d7%99%d7%9c%d7%93%d7%99%d7%9d/',
  '/movie/%d7%a1%d7%a8%d7%98%d7%95%d7%9f-1/', '/reviews/%d7%94%d7%9e%d7%9c%d7%a6%d7%941/',
  '/services/%d7%90%d7%99%d7%9e%d7%95%d7%a0%d7%99-%d7%9e%d7%90%d7%a1%d7%98%d7%a8%d7%a1/',
  '/category/uncategorized/',
];

const bad = new Map(), errs = new Map(), offsite = new Map();
for (const path of PAGES) {
  const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setCacheEnabled(false);
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    if (/schoolmaim\.co\.il|plesk\.page|koranitours/.test(r.url())) offsite.set(r.url().slice(0, 70), path);
    if (r.resourceType() === 'media') return r.abort();
    r.continue();
  });
  p.on('response', (r) => { if (r.status() >= 400) bad.set(decodeURIComponent(r.url()).replace('http://localhost:4321', ''), path); });
  p.on('pageerror', (e) => errs.set(String(e).slice(0, 80), path));
  try {
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto('http://localhost:4321' + path, { waitUntil: 'networkidle2', timeout: 60000 });
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 800) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } });
    await new Promise((r) => setTimeout(r, 600));
  } catch (e) { errs.set('NAV ' + e.message.slice(0, 50), path); }
  await b.close();
  process.stdout.write('.');
}
const show = (l, m) => { console.log(`\n${l}: ${m.size || 'none'}`); for (const [k, v] of [...m].slice(0, 12)) console.log(`   ${k}   (e.g. ${decodeURIComponent(v)})`); };
console.log(`\nswept ${PAGES.length} representative pages`);
show('404s', bad); show('JS errors', errs); show('requests to old host', offsite);
