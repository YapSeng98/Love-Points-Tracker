// The app icon (2026-11-30): added to the Mac's Dock the app was a blank square, because index.html declared no icon at
// all — and the first fix would have shipped none either, since .gitignore's `*.png` silently left the files out.
// Serve the repo first:  python3 -m http.server 8765   (or APP_URL=http://localhost:PORT/index.html)
//   node tools/icon-test.js
//   APP_URL=https://yapseng98.github.io/Love-Points-Tracker/index.html node tools/icon-test.js   (after a push: is it live?)
//
// - index.html declares the icon all three ways: a manifest (Safari's Dock has been seen to read it), an apple-touch-icon
//   (iOS home screen) and a favicon (tabs) — and the name without the title's 🐾
// - every file it points at is served, is a PNG of exactly the size it claims, opaque to the corners (iOS paints
//   transparency black), and is not gitignored
// - Chrome parses the manifest with no errors and finds it installable; it opens as an app (standalone — without it a
//   new iPhone home-screen icon would open in Safari), from the app's own page, with a 512 icon for the Dock

const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const path = require('path');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)/.test(APP_URL);
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const EMOJI = /\p{Extended_Pictographic}/u;

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1].toLowerCase(), m[2]]));
const pngSize = (buf) => buf.length > 24 && buf.toString('latin1', 1, 4) === 'PNG' ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : null;
async function get(url) {
  const r = await fetch(url, { cache: 'no-store' });
  return { status: r.status, type: (r.headers.get('content-type') || '').split(';')[0], buf: Buffer.from(await r.arrayBuffer()) };
}
const ignored = (file) => { try { execFileSync('git', ['check-ignore', '-q', file], { cwd: ROOT }); return true; } catch (e) { return false; } };

(async () => {
  console.log(`icons of ${APP_URL}`);
  const html = (await get(APP_URL)).buf.toString('utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  const links = [...head.matchAll(/<link\b[^>]*>/g)].map((m) => attrs(m[0]));
  const rel = (r) => links.filter((l) => (l.rel || '').split(/\s+/).includes(r));
  const touch = rel('apple-touch-icon'), fav = rel('icon'), man = rel('manifest');
  const title = (/<meta name="apple-mobile-web-app-title" content="([^"]*)"/.exec(head) || [])[1];

  console.log('\nwhat index.html declares');
  ok(touch.length === 1 && touch[0].sizes === '180x180', `an apple-touch-icon, 180×180 (iOS home screen): ${JSON.stringify(touch.map((l) => l.href))}`);
  ok(fav.some((l) => l.sizes === '32x32') && fav.length >= 1, `a 32×32 favicon (tabs): ${JSON.stringify(fav.map((l) => l.href))}`);
  ok(man.length === 1, `a manifest (Safari's Dock): ${JSON.stringify(man.map((l) => l.href))}`);
  ok(title && !EMOJI.test(title), `the home-screen / Dock name has no emoji (the Dock said 「🐾 恋爱积分簿」): 「${title}」`);

  console.log('\nthe files');
  const pngs = [...touch, ...fav].map((l) => ({ href: l.href, sizes: l.sizes }));
  let mf = null;
  if (man.length) {
    const r = await get(new URL(man[0].href, APP_URL).href);
    ok(r.status === 200, `${man[0].href} is served (${r.status}, ${r.type || 'no type'})`);
    try { mf = JSON.parse(r.buf.toString('utf8')); ok(true, `${man[0].href} is JSON`); } catch (e) { ok(false, `${man[0].href} is JSON: ${e.message}`); }
    if (!LOCAL) ok(/manifest\+json|json/.test(r.type), `…and served as a manifest (${r.type})`);
    if (mf) for (const ic of mf.icons || []) pngs.push({ href: new URL(ic.src, new URL(man[0].href, APP_URL)).href, sizes: ic.sizes, inManifest: true });
    if (LOCAL) ok(!ignored(man[0].href), `${man[0].href} is not gitignored`);
  }
  const seen = new Set();
  for (const p of pngs) {
    const url = new URL(p.href, APP_URL).href; if (seen.has(url + p.sizes)) continue; seen.add(url + p.sizes);
    const name = url.split('/').pop(), r = await get(url), sz = pngSize(r.buf);
    ok(r.status === 200 && sz, `${name} is served as a PNG (${r.status}, ${r.type})${p.inManifest ? ' — from the manifest' : ''}`);
    ok(sz && `${sz[0]}x${sz[1]}` === p.sizes, `…${p.sizes} as declared (it is ${sz ? sz.join('×') : '?'})`);
    if (LOCAL) ok(!ignored(name), `…and not gitignored (.gitignore has *.png: an ignored icon never reaches the site)`);
  }

  console.log('\nin Chrome');
  // a real profile, not Playwright's throwaway one: Chrome calls nothing installable in incognito ('in-incognito')
  const prof = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'icon-test-'));
  const b = await chromium.launchPersistentContext(prof, { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const page = b.pages()[0] || await b.newPage();
  await page.goto(APP_URL); await page.waitForTimeout(800);
  // opaque to the corners, every icon: iOS fills transparency with black
  const corners = await page.evaluate(async (urls) => {
    const out = {};
    for (const u of urls) {
      const im = new Image(); im.src = u; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const w = c.width - 1, h = c.height - 1;
      out[u.split('/').pop()] = Math.min(...[[0, 0], [w, 0], [0, h], [w, h], [w >> 1, h >> 1]].map(([a, b2]) => x.getImageData(a, b2, 1, 1).data[3]));
    }
    return out;
  }, [...new Set(pngs.map((p) => new URL(p.href, APP_URL).href))]);
  for (const [n, a] of Object.entries(corners)) ok(a === 255, `${n} is opaque to its corners (alpha ${a})`);
  const cdp = await b.newCDPSession(page);
  const am = await cdp.send('Page.getAppManifest');
  ok(am.url && (am.errors || []).length === 0, `Chrome reads the manifest with no errors${(am.errors || []).length ? ': ' + am.errors.map((e) => e.message).join('; ') : ''}`);
  let inst = null;
  try { inst = await cdp.send('Page.getInstallabilityErrors'); } catch (e) { /* older Chrome */ }
  if (inst) ok(inst.installabilityErrors.length === 0, `Chrome finds it installable${inst.installabilityErrors.length ? ': ' + inst.installabilityErrors.map((e) => e.errorId).join(', ') : ''}`);
  if (mf) {
    const base = new URL(man[0].href, APP_URL), start = new URL(mf.start_url || '.', base).href, scope = new URL(mf.scope || '.', base).href;
    ok(mf.name && !EMOJI.test(mf.name) && mf.name === title, `the manifest's name is the same name: 「${mf.name}」`);
    ok(mf.display === 'standalone', `it opens as an app, not a Safari tab (display: ${mf.display})`);
    ok(start.startsWith(scope), `it starts inside its scope (${start} in ${scope})`);
    const sp = await get(start);
    ok(sp.status === 200 && /name="app-html-v"/.test(sp.buf.toString('utf8')), `…on the app's own page (${sp.status})`);
    ok((mf.icons || []).some((i) => (i.sizes || '').split(/\s+/).some((s) => parseInt(s, 10) >= 512)), 'a 512 icon for the Dock');
  }
  await b.close();
  require('fs').rmSync(prof, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
