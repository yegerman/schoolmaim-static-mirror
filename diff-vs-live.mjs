// Structural diff of every mirrored page against the live site, to catch content the
// mirror silently lost: missing sections/widgets, dropped text, media that differs.
// URLs are compared by basename because the mirror rewrites paths.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'public';
const urls = readFileSync('urls.txt', 'utf8').trim().split('\n');

const localPathFor = (url) => {
  const p = decodeURIComponent(new URL(url).pathname);
  return join(ROOT, p, 'index.html');
};

// The footer agency credit was deliberately removed from the mirror. Cut it out of the live
// HTML too, so that one intentional change does not drown out real differences.
const dropCredit = (html) => {
  const marker = html.indexOf('elementor-element-19cb8f45');
  if (marker === -1) return html;
  const open = html.lastIndexOf('<div', marker);
  const tag = /<\/?div\b[^>]*>/gi;
  tag.lastIndex = open;
  let depth = 0;
  for (let m; (m = tag.exec(html)); ) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(0, open) + html.slice(m.index + m[0].length);
  }
  return html;
};

// Strip the parts that legitimately differ (nonce-ish ids, our own rewrites) before
// measuring, so the numbers reflect content rather than plumbing.
const fingerprint = (html) => {
  const count = (re) => (html.match(re) ?? []).length;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const media = new Set();
  for (const m of html.matchAll(/[^"'\s(]+\.(?:jpg|jpeg|png|webp|avif|gif|svg|mp4|mov|webm)/gi)) {
    media.add(decodeURIComponent(m[0].split('/').pop().replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))));
  }
  return {
    textLen: text.length,
    text,
    containers: count(/class="[^"]*\be-con\b/g),
    widgets: count(/class="[^"]*\belementor-widget\b/g),
    headings: count(/<h[1-6][\s>]/gi),
    images: count(/<img[\s>]/gi),
    videos: count(/<video[\s>]/gi),
    links: count(/<a\s[^>]*href=/gi),
    forms: count(/<form[\s>]/gi),
    media,
  };
};

const pad = (s, n) => String(s).padEnd(n);
let problems = 0;

for (const url of urls) {
  const lp = localPathFor(url);
  const slug = decodeURIComponent(new URL(url).pathname);
  if (!existsSync(lp)) {
    console.log(`MISSING PAGE  ${slug}`);
    problems++;
    continue;
  }
  const res = await fetch(url);
  const liveHtml = dropCredit(await res.text());
  const live = fingerprint(liveHtml);
  const mine = fingerprint(readFileSync(lp, 'utf8'));

  const diffs = [];
  for (const k of ['containers', 'widgets', 'headings', 'images', 'videos', 'links', 'forms']) {
    if (live[k] !== mine[k]) diffs.push(`${k} ${live[k]}->${mine[k]}`);
  }
  // Text is allowed to wobble slightly (dates, counters); flag anything over 1%.
  const textDelta = Math.abs(live.textLen - mine.textLen);
  if (textDelta > Math.max(20, live.textLen * 0.01)) diffs.push(`text ${live.textLen}->${mine.textLen}`);

  const lostMedia = [...live.media].filter((m) => !mine.media.has(m));
  if (lostMedia.length) diffs.push(`media missing: ${lostMedia.slice(0, 6).join(', ')}`);

  if (diffs.length) {
    console.log(`DIFF  ${pad(slug, 50)}  ${diffs.join(' | ')}`);
    problems++;
  }
}

console.log(problems ? `\n${problems} page(s) differ` : `\nall ${urls.length} pages match structurally`);
