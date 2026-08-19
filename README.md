# schoolmaim.co.il — static mirror

A frozen static copy of the WordPress site `https://schoolmaim.co.il/`
(מים — בית הספר המוביל לשחייה), taken before its hosting was deprecated.
Deployed to Vercel as plain static files — no PHP, no database, no build step.

Everything served lives in `public/`. The original site's URL structure is preserved
exactly (`/גלריה/`, `/מחירים/`, `/movie/…`, …), so existing search rankings and inbound
links keep working once DNS points at Vercel.

## What still works

- All 54 pages, RTL Hebrew layout, Elementor styling, animations, galleries, lightbox.
- Both contact forms — they were already pure client-side JS that opens
  `https://wa.me/972505999882?text=…`, so nothing was lost.
- The accessibility widget (`accessible-poetry`), which is client-side only.
- All videos and images, including the Elementor hero background videos.

## What is gone

- The WordPress admin. Content edits now mean editing HTML in `public/`.
- `/wp-json/*`, `/feed/`, `/comments/feed/`, `/xmlrpc.php` return 404. Nothing on the
  site consumed them; they were only `<link rel="alternate">` hints in `<head>`.

## Deploying

The Vercel CLI needs a one-time interactive login (it opens a browser):

```bash
vercel login
```

Then, from this directory:

```bash
vercel
```

That produces a preview URL. Check it, then promote:

```bash
vercel --prod
```

Finally, add `schoolmaim.co.il` and `www.schoolmaim.co.il` to the project under
Settings → Domains, and only then repoint DNS at the registrar to the records Vercel
shows (apex `A` → `76.76.21.21`, `www` → `CNAME cname.vercel-dns.com`). Verify the
preview first — the DNS change is the step that is awkward to undo.

`vercel.json` sets `trailingSlash: true` — this matters. Every WordPress URL ends in a
slash and every canonical tag includes it; without the flag Vercel would 301 `/מחירים/`
to `/מחירים` and change every indexed URL.

## How the mirror was produced

The scripts are kept for reproducibility — you do not need to run them again.

1. `urls.txt` — the 54 page URLs, from `wp-sitemap*.xml`.
2. `wget --mirror --page-requisites --adjust-extension --convert-links …` into `public/`.
3. `node fix-mirror.mjs` — strips wget's `?ver=` cache-busters out of asset filenames, and
   repairs the navigation: wget had resolved every menu link through WordPress's `/?p=N`
   shortlinks, so the whole nav pointed at `index.html%3Fp=979.html` duplicates instead of
   the real page directories.
4. `node fetch-missing.mjs` — Elementor keeps lightbox, gallery and background-video URLs
   inside JSON-encoded `data-*` attributes, which wget's HTML parser never follows. This
   sweeps those out (including `\/` and `\uXXXX` escaped forms) and downloads what is missing.
5. Two videos exceeded the 100 MB per-file ceiling that GitHub and Vercel both enforce, so
   they were re-encoded from 4K (2160×3840) to 1080p H.264:

   | file | before | after |
   |---|---|---|
   | `הדגמה-של-שעור.mov` → `.mp4` | 523 MB HEVC | ~49 MB |
   | `הרגלי-מיםגם-לקמפיין.mp4` | 116 MB | ~15 MB |

   Untouched originals are in `originals/` (gitignored — keep a copy elsewhere).
   The `.mov` became `.mp4` because `video/quicktime` playback is unreliable in Firefox;
   the one page referencing it was updated.
6. Two hero background videos were still hosted on the site's old Plesk staging domain
   (`vigilant-bardeen.185-60-171-25.plesk.page`) and one footer image on an unrelated site
   (`koranitours.co.il`). All were pulled local, so the mirror has no dead dependency on
   hosts that are going away.

7. `node relativize-assets.mjs` — Elementor writes media URLs into JSON `data-*` attributes as
   absolute `https://schoolmaim.co.il/wp-content/...`. Left alone the mirror fetches those from
   the live server instead of itself, so a preview deploy depends on the host being switched off
   and local copies are never used. Asset URLs are now root-relative; page-level absolutes
   (canonical, `og:url`, JSON-LD) are deliberately left alone — they must stay absolute for SEO
   and the domain is not changing.
8. `node fetch-runtime-assets.mjs` — **this one prevented a production break.** Elementor loads a
   lot of its frontend as webpack chunks requested at runtime (`lightbox.<hash>.bundle.min.js`,
   `nav-menu.*`, `gallery.*`, `posts.*`, `load-more.*`, `dialog.min.js`, conditional CSS, …).
   Those URLs appear nowhere in the HTML, so wget never fetched them and the mirror was quietly
   loading them from the live server. Once that server goes away — or the domain points at Vercel
   — they 404 and the lightbox, gallery, nav menu, contact buttons and articles list stop working.
   This drives a real browser over every page, records what is actually requested, and downloads
   what is missing. 17 files were recovered this way.

`node check-mirror.mjs` audits the result: it walks every reference in every page and
stylesheet and asserts the target exists on disk. `node sweep-404.mjs` is the stronger check —
it loads pages in a real browser and reports 404s, JS errors and any request that escapes to the
old host. Static scanning cannot see runtime-built URLs; only the browser can.

> If you ever re-run `fetch-missing.mjs`, do it when no `ffmpeg` re-encode is in flight —
> it will happily re-download a 121 MB original over a compressed replacement.

## Remaining external dependencies

Fonts come from `fonts.googleapis.com` (live CDN, left as-is). Outbound links point at
`wa.me`, Instagram, Facebook, Waze, and YouTube — all intentional.

## Deliberate changes from the original

Four, and only four:

1. **The footer agency credit was removed** — the `האתר נבנה ועוצב ע"י` heading and the iconiq
   logo linking to `iconiqmedia.co.il`, on all 54 pages (`remove-credit.mjs`). The logo file was
   deleted with it. The verification tools strip the same block from the live page before
   comparing, so this change does not mask real differences.
2. **Two videos were re-encoded** to get under the 100 MB per-file limit (see above).
3. **The hero video was re-encoded to 1080p** — `סרטון-מוכן-עם-החדשים-1.mp4`. The source
   uploaded to WordPress is 1280×720 (confirmed against the live media library: no
   higher-resolution copy exists), but the hero displays it at 1920×1080 on a normal desktop and
   2560×1440 on a large one, so the browser was stretching it 1.5–2×. It is now upscaled once,
   properly (denoise → lanczos → mild sharpen, CRF 24, audio dropped since Elementor plays it
   muted): 8.4 MB → 22 MB. This does **not** add detail that was never recorded — it only avoids
   the browser's naive stretch. A genuinely sharp hero needs a higher-resolution master from the
   owner; the 720p original is kept in `originals/`.
4. **The main menu was made to fit on one line** — see `public/wp-content/site-fixes.css`.
   The 10 menu items need ~1019px, but the header only gives the nav 988px at 1440, 876px at
   1280 and 750px at 1100, so `צור קשר` wrapped onto a second row on every common laptop
   width. The fix scales item font-size and padding with the viewport; at ~1540px and above it
   resolves to the original 20px and changes nothing, and below 1025px Elementor's burger menu
   takes over untouched. Side effect: the header is 25px shorter where it used to wrap.
   `inject-fixes.mjs` links the stylesheet from every page (idempotent).

## Known cosmetic defect, inherited

`/הצהרת-נגישות/` contains two malformed links whose `href` values have escaped quotes
baked into them (`\"https://www.schoolmaim.co.il\"`, `\"tel:052-3805050\"`). They are
broken on the live WordPress site too; the mirror reproduces them faithfully rather than
silently editing page content. Fixing them means editing that page's HTML.
