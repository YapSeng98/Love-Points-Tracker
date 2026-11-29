// 设置 says which version this phone runs and when it went live, and an update says so once (asked 2026-11-29:
// 「can show the updated time and version in the app? so i can know which version ady done」).
// Serve the repo first:  python3 -m http.server 8765   (or APP_URL=http://localhost:PORT/index.html)
//   node tools/version-test.js
//
// - 设置's last line: 「版本 v-100 · 11月29日 10:30 更新」 with the full name (v2026.11.29-100) under it, read from
//   APP_VERSION and APP_BUILT, in both themes, readable (not the faint 11px line it was)
// - a phone opening the app for the first time remembers the version quietly (no note)
// - the first open after an update says 「已更新到 v-100 · 11月29日 10:30」 once, then never again for that version

const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SRC = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const VER = /const APP_VERSION = '([^']+)'/.exec(SRC)[1], BUILT = /const APP_BUILT = '([^']+)'/.exec(SRC)[1];
const N = 'v-' + /-(\d+)$/.exec(VER)[1], m = /^\d{4}-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(BUILT), WHEN = `${+m[1]}月${+m[2]}日 ${m[3]}`;

(async () => {
  console.log(`APP_VERSION ${VER} · APP_BUILT ${BUILT} → 「版本 ${N} · ${WHEN} 更新」`);
  ok(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(BUILT), 'APP_BUILT is a day and a time (YYYY-MM-DD HH:MM)');
  ok(BUILT.slice(0, 10).replace(/-/g, '.') === VER.slice(1, 11), `APP_BUILT's day is APP_VERSION's day (bump them together)`);
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const scheme of ['light', 'dark']) {
    console.log(`\n${scheme}`);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP_URL); await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
    if (scheme === 'dark') await p.evaluate(() => { try { localStorage.setItem('theme_mode', 'dark'); } catch (e) {} document.documentElement.dataset.theme = 'dark'; });
    await p.evaluate(() => App.demoMode()); await sleep(900);
    // 设置's version line
    await p.evaluate(() => { const b = document.querySelector('#tab-home .settings-btn') || document.querySelector('.settings-btn'); b.click(); }); await sleep(500);
    const tag = await p.evaluate(() => { const t = document.getElementById('app-version-tag'); t.scrollIntoView({ block: 'center' }); const [a, b] = t.children; const cs = a && getComputedStyle(a), r = t.getBoundingClientRect(); return { a: a && a.textContent, b: b && b.textContent, size: cs && parseFloat(cs.fontSize), op: parseFloat(getComputedStyle(t).opacity), w: r.width, h: r.height }; });
    ok(tag.a === `版本 ${N} · ${WHEN} 更新`, `设置 says 「${tag.a}」`);
    ok(tag.b === VER, `…with the full name under it (${tag.b})`);
    ok(tag.size >= 13 && tag.op >= 0.99, `…at 13px and full strength (it was 11px at 60%): ${tag.size}px, ${tag.op}`);
    await sleep(300);
    const shot = await p.locator('#app-version-tag').screenshot();
    // readable: the darkest and the lightest of the line's own pixels are far apart (rendered pixels, CLAUDE.md §7.3)
    const contrast = await p.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, L = []; for (let i = 0; i < d.length; i += 4) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; L.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2])); } L.sort((x, y) => x - y); const lo = L[Math.floor(L.length * 0.01)], hi = L[Math.floor(L.length * 0.99)]; return (hi + 0.05) / (lo + 0.05); }, shot.toString('base64'));
    ok(contrast >= 4.5, `…readable: ${contrast.toFixed(1)}:1 between the words and their ground`);
    // the note after an update
    const toast = async () => { for (let i = 0; i < 30; i++) { const t = await p.evaluate(() => { const e = document.querySelector('.toast'); return e ? e.textContent : null; }); if (t) return t; await sleep(100); } return null; };
    await p.evaluate(() => { document.querySelectorAll('.toast').forEach((e) => e.remove()); localStorage.removeItem('app_seen_ver'); App._noteUpdateTest(); });
    ok(await toast() === null, 'a phone opening the app for the first time: no note');
    ok(await p.evaluate(() => localStorage.getItem('app_seen_ver')) === VER, '…it only remembers the version');
    await p.evaluate(() => { localStorage.setItem('app_seen_ver', 'v2026.11.28-98'); App._noteUpdateTest(); });
    const t1 = await toast();
    ok(t1 === `已更新到 ${N} · ${WHEN}`, `the first open after an update says 「${t1}」`);
    ok(await p.evaluate(() => localStorage.getItem('app_seen_ver')) === VER, '…and remembers it');
    await sleep(2800);
    await p.evaluate(() => { document.querySelectorAll('.toast').forEach((e) => e.remove()); App._noteUpdateTest(); });
    ok(await toast() === null, '…and never again for the same version');
    ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
