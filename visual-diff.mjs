// Pixel-diffs every mirrored page against the live site and writes side-by-side evidence
// for anything that differs. Usage: node visual-diff.mjs [--mobile] [--only <substring>]
//
// Both sides are put into the same deterministic state before capture, otherwise every page
// "differs" for reasons that have nothing to do with the mirror:
//   - Elementor reveals content with scroll-triggered entrance animations (.elementor-invisible)
//   - background videos and carousels are moving pictures
//   - lazy images only load once scrolled into view
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import puppeteer from 'puppeteer';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const MOBILE = process.argv.includes('--mobile');
const onlyIdx = process.argv.indexOf('--only');
const ONLY = onlyIdx > -1 ? process.argv[onlyIdx + 1] : null;
// --baseline compares the live site against ITSELF. Whatever noise that produces is the
// floor of this method (rotating slideshows, carousels, entrance-animation timing); only
// mirror-vs-live differences ABOVE that floor are real gaps.
const BASELINE = process.argv.includes('--baseline');

const VIEWPORT = MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 };
const OUT = `visual-diff/${BASELINE ? 'baseline' : MOBILE ? 'mobile' : 'desktop'}`;
const LOCAL = 'http://localhost:4321';
const THRESHOLD = 0.5; // percent of pixels differing before a page is worth looking at

const urls = readFileSync('urls.txt', 'utf8').trim().split('\n');
mkdirSync(OUT, { recursive: true });

const FREEZE = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    animation-play-state: paused !important;
  }
  .elementor-invisible { visibility: visible !important; opacity: 1 !important; }
  /* the accessibility widget animates its own icon */
  #acp-toolbar, .acp-toolbar { display: none !important; }
`;

async function settle(page) {
  await page.addStyleTag({ content: FREEZE });
  // Reveal everything Elementor would have animated in on scroll, and load lazy images.
  await page.evaluate(async () => {
    // The footer agency credit was deliberately removed from the mirror; drop it from the live
    // side too so our one intentional change does not mask real differences.
    document.querySelector('.elementor-element-19cb8f45')?.remove();
    document.querySelectorAll('.elementor-invisible').forEach((el) => el.classList.remove('elementor-invisible'));
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => (img.loading = 'eager'));
    // scroll through the document so IntersectionObserver-driven content initialises
    const h = document.body.scrollHeight;
    for (let y = 0; y < h; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 300));
    // freeze every video on its first frame so motion cannot register as a difference
    for (const v of document.querySelectorAll('video')) {
      try {
        v.pause();
        v.currentTime = 0;
        v.style.visibility = 'hidden'; // decoded frames differ by codec; compare layout, not pixels
      } catch {}
    }
    // park every carousel on its first slide — an autoplaying Swiper otherwise reports a
    // difference on every run, including live-vs-live
    for (const el of document.querySelectorAll('.swiper, .swiper-container')) {
      const sw = el.swiper;
      if (!sw) continue;
      try {
        sw.autoplay?.stop();
        sw.slideTo(0, 0);
      } catch {}
    }
    // A looped Swiper parks its clones off-canvas, and how far off depends on which slide it
    // stopped at. In RTL that leaks into documentElement.scrollWidth, which shifts the whole
    // full-page screenshot sideways — a 15px shift reads as a diff on every edge in the page.
    // Pin it so the comparison measures content, not carousel position.
    document.documentElement.style.overflowX = 'hidden';
    await new Promise((r) => setTimeout(r, 200));
  });

  // Wait for every image and font to actually finish. Local files resolve instantly while
  // the live site is over the network — without this, "live is missing an image" is really
  // "live had not loaded it yet", which is not a difference in the mirror.
  await page.evaluate(async () => {
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? null
          : new Promise((res) => {
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
              setTimeout(res, 15000);
            }),
      ),
    );
    // background-images are not in document.images; force-decode them the same way
    const urls = new Set();
    for (const el of document.querySelectorAll('*')) {
      const m = getComputedStyle(el).backgroundImage.match(/url\("?([^")]+)/);
      if (m && !m[1].startsWith('data:')) urls.add(m[1]);
    }
    await Promise.all(
      [...urls].map(
        (u) =>
          new Promise((res) => {
            const i = new Image();
            i.onload = i.onerror = res;
            i.src = u;
            setTimeout(res, 15000);
          }),
      ),
    );
    await document.fonts.ready;
  });
  // The mirror serves from disk and the live site over the network, so give the slower side
  // real headroom. Without this, "live is missing an image" is just "live was still fetching".
  await new Promise((r) => setTimeout(r, 6000));
  await new Promise((r) => setTimeout(r, 600));
}

async function shoot(page, url) {
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
  await settle(page);
  const buf = await page.screenshot({ fullPage: true });
  return PNG.sync.read(Buffer.from(buf));
}

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const [livePage, minePage] = [await browser.newPage(), await browser.newPage()];
for (const p of [livePage, minePage]) await p.setViewport(VIEWPORT);

const results = [];
for (const url of urls) {
  const path = new URL(url).pathname;
  if (ONLY && !decodeURIComponent(path).includes(ONLY)) continue;
  const name = (decodeURIComponent(path).replace(/^\/|\/$/g, '') || 'home').replace(/\//g, '_');
  try {
    const live = await shoot(livePage, url);
    const mine = await shoot(minePage, BASELINE ? url : LOCAL + path);

    const w = Math.min(live.width, mine.width);
    const h = Math.min(live.height, mine.height);
    const heightDelta = Math.abs(live.height - mine.height);
    const crop = (png) => {
      const out = new PNG({ width: w, height: h });
      PNG.bitblt(png, out, 0, 0, w, h, 0, 0);
      return out;
    };
    const a = crop(live);
    const b = crop(mine);
    const diff = new PNG({ width: w, height: h });
    const differing = pixelmatch(a.data, b.data, diff.data, w, h, { threshold: 0.12, includeAA: true });
    const pct = (differing / (w * h)) * 100;

    results.push({ name, pct, heightDelta, liveH: live.height, mineH: mine.height });
    if (pct > THRESHOLD || heightDelta > 40) {
      writeFileSync(`${OUT}/${name}.diff.png`, PNG.sync.write(diff));
      writeFileSync(`${OUT}/${name}.live.png`, PNG.sync.write(a));
      writeFileSync(`${OUT}/${name}.mine.png`, PNG.sync.write(b));
    }
    const flag = pct > THRESHOLD || heightDelta > 40 ? 'DIFF' : 'ok  ';
    console.log(`${flag} ${pct.toFixed(2).padStart(6)}%  Δh=${String(heightDelta).padStart(4)}  ${name}`);
  } catch (e) {
    console.log(`FAIL              ${name}: ${e.message}`);
    results.push({ name, pct: NaN, error: e.message });
  }
}

await browser.close();

const bad = results.filter((r) => r.pct > THRESHOLD || r.heightDelta > 40 || Number.isNaN(r.pct));
console.log(`\n${results.length} pages compared, ${bad.length} need attention`);
for (const r of bad.sort((x, y) => (y.pct || 0) - (x.pct || 0))) {
  console.log(`  ${r.name}: ${Number.isNaN(r.pct) ? r.error : `${r.pct.toFixed(2)}% Δh=${r.heightDelta} (live ${r.liveH} vs mine ${r.mineH})`}`);
}
console.log(bad.length ? `\nevidence written to ${OUT}/` : '');
