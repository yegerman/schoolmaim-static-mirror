// Proves the Elementor banner ("background") videos actually autoplay in the mirror, and
// compares that against the live site. Browsers pause media in hidden tabs, so this runs a
// visible page and samples currentTime over time rather than trusting a single snapshot.
import puppeteer from 'puppeteer';

const PAGES = [
  ['/', 'home'],
  ['/%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%9c%d7%99%d7%9c%d7%93%d7%99%d7%9d/', 'שחייה לילדים'],
  ['/%d7%a9%d7%97%d7%99%d7%99%d7%94-%d7%9c%d7%9e%d7%91%d7%95%d7%92%d7%a8%d7%99%d7%9d/', 'שחייה למבוגרים'],
];

const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});

const probe = async (base, path) => {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  try {
    await page.goto(base + path, { waitUntil: 'networkidle2', timeout: 90000 });
    return await page.evaluate(async () => {
      const v = document.querySelector('.elementor-background-video-hosted');
      if (!v) return { present: false };
      const samples = [];
      for (let i = 0; i < 4; i++) {
        samples.push(+v.currentTime.toFixed(2));
        await new Promise((r) => setTimeout(r, 700));
      }
      return {
        present: true,
        src: decodeURIComponent((v.currentSrc || v.src || '').split('/').pop()),
        host: (() => { try { return new URL(v.currentSrc || v.src).host; } catch { return null; } })(),
        errorCode: v.error?.code ?? null,
        readyState: v.readyState,
        size: `${v.videoWidth}x${v.videoHeight}`,
        samples,
        advanced: +(samples.at(-1) - samples[0]).toFixed(2),
      };
    });
  } catch (e) {
    return { error: e.message };
  } finally {
    await page.close();
  }
};

for (const [path, label] of PAGES) {
  const live = await probe('https://schoolmaim.co.il', path);
  const mine = await probe('http://localhost:4321', path);
  const fmt = (r) =>
    r.error ? `error: ${r.error}`
    : !r.present ? 'no banner video'
    : r.errorCode ? `BROKEN (media error ${r.errorCode}, host ${r.host})`
    : `plays: ${r.samples.join(' -> ')} (+${r.advanced}s) ${r.size} ${r.src}`;
  console.log(`\n${label}`);
  console.log(`  live   ${fmt(live)}`);
  console.log(`  mirror ${fmt(mine)}`);
}

await browser.close();
