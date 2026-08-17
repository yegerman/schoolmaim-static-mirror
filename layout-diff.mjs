// Deterministic visual verification: compares the computed layout box and key painted styles
// of every element, mirror vs live, on every page at both widths.
//
// Screenshot diffing on this site keeps tripping over things that differ between two loads of
// the SAME page — a looped Swiper parked on a different slide, a rotating background slideshow,
// scroll-triggered entrance animations, network-vs-disk image timing. This measures geometry
// and paint properties instead, which are stable, and reports the element identity of anything
// that actually differs. Carousel interiors are excluded because their offset is by definition
// position-dependent.
//
// Usage: node layout-diff.mjs [--width 390] [--only <substring>]
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer';

const widthIdx = process.argv.indexOf('--width');
const WIDTH = widthIdx > -1 ? Number(process.argv[widthIdx + 1]) : 1280;
const onlyIdx = process.argv.indexOf('--only');
const ONLY = onlyIdx > -1 ? process.argv[onlyIdx + 1] : null;
const LOCAL = 'http://localhost:4321';
// --baseline measures the live site against itself, so run-to-run instability (in-flight
// entrance animations, Elementor's JS-computed justified gallery) can be told apart from a
// real difference in the mirror.
const BASELINE = process.argv.includes('--baseline');

const urls = readFileSync('urls.txt', 'utf8').trim().split('\n');

// The agency credit in the footer was deliberately removed from the mirror, so drop it from
// the live side too — otherwise our one intentional change masks every real difference.
export const CREDIT_SELECTOR = '.elementor-element-19cb8f45';

const COLLECT = () => {
  document.querySelector('.elementor-element-19cb8f45')?.remove();
  // Reveal anything held back by a scroll animation so both sides are in the same state.
  document.querySelectorAll('.elementor-invisible').forEach((el) => el.classList.remove('elementor-invisible'));
  const out = [];
  let i = 0;
  for (const el of document.querySelectorAll('body *')) {
    i++;
    // Carousel interiors and their pagination reflect which slide is showing, which differs
    // between any two loads — including two loads of the same page.
    if (el.closest('.swiper-wrapper, .swiper-pagination')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const s = getComputedStyle(el);
    out.push([
      `${i}:${el.tagName.toLowerCase()}.${(el.className || '').toString().trim().split(/\s+/).slice(0, 2).join('.')}`,
      Math.round(r.width),
      Math.round(r.height),
      Math.round(r.left),
      s.display,
      s.fontSize,
      s.fontWeight,
      s.color,
      s.backgroundColor,
      s.textAlign,
      s.borderRadius,
    ].join('|'));
  }
  return out;
};

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

const grab = async (url) => {
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: 900 });
  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 120000 });
    // Elementor animates buttons and headings in with transforms. An element caught mid-flight
    // has the right size but a shifted `left`, which looks exactly like a layout difference —
    // and the mirror loads from disk, so its animations are always further along than live's.
    await page.addStyleTag({
      content: `*, *::before, *::after { animation: none !important; transition: none !important; transform: none !important; }`,
    });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 50));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 400));
    });
    await page.evaluate(() => document.fonts.ready);
    return await page.evaluate(COLLECT);
  } finally {
    await page.close();
  }
};

let problems = 0;
let compared = 0;
for (const url of urls) {
  const path = new URL(url).pathname;
  const label = decodeURIComponent(path).replace(/^\/|\/$/g, '') || 'home';
  if (ONLY && !label.includes(ONLY)) continue;
  try {
    const [live, mine] = [await grab(url), await grab(BASELINE ? url : LOCAL + path)];
    compared++;
    if (live.length !== mine.length) {
      console.log(`DIFF ${label}: element count ${live.length} -> ${mine.length}`);
      problems++;
      continue;
    }
    const mismatches = [];
    for (let i = 0; i < live.length; i++) {
      if (live[i] !== mine[i]) mismatches.push(`\n        live: ${live[i]}\n        mine: ${mine[i]}`);
    }
    if (mismatches.length) {
      console.log(`DIFF ${label}: ${mismatches.length}/${live.length} elements differ${mismatches.slice(0, 4).join('')}`);
      problems++;
    } else {
      console.log(`ok   ${label}  (${live.length} elements identical)`);
    }
  } catch (e) {
    console.log(`FAIL ${label}: ${e.message}`);
    problems++;
  }
}

await browser.close();
console.log(`\n@${WIDTH}px: ${compared} pages compared, ${problems} with differences`);
