// Does 卡丁车 still look the same? The committed kartbomb.html (git HEAD, or AB_REF=<commit>) against the working copy,
// frame for frame: the same race (Math.random seeded, the page's own loop stopped, every step taken here at 1/60 s with
// the same bot), rendered once each, screenshots compared pixel by pixel (the world, the vignette and the words). The same
// code gives 0. Writes old / new / where they differ, one above the other, to SHOTS (default /tmp) for a look.
// Serve the repo first:  python3 -m http.server 8765
//   node tools/kart-ab.js                   CASES=night:1p:844x390:400,…  (track:1p|2p:WxH:steps)  RES=1 (the world's resolution)
//   AB_MAX=1 node tools/kart-ab.js          fails a case with more than 1% of its pixels clearly different (>24 of 255)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const URL = process.env.KB_URL || 'http://localhost:8765/kartbomb.html', SHOTS = process.env.SHOTS || '/tmp', MAX = +(process.env.AB_MAX || 0);
const OLD = execSync(`git show ${process.env.AB_REF || 'HEAD'}:kartbomb.html`, { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 64 << 20 });
const CASES = (process.env.CASES || 'sakura:1p:844x390:300,beach:1p:844x390:420,snow:1p:390x844:360,candy:2p:390x844:300,night:1p:844x390:400,autumn:1p:844x390:380,park:2p:844x390:520,farm:1p:390x844:420,sky:1p:1280x800:380,night:2p:390x844:300')
  .split(',').map((s) => { const [t, m, sz, n] = s.split(':'); const [w, h] = sz.split('x').map(Number); return { t, m, w, h, n: +n }; });
const RESV = +(process.env.RES || 1);
async function frame(b, which, c) {
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2, hasTouch: c.w < 900, isMobile: c.w < 900 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
  if (which === 'old') await p.route('**/kartbomb.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: OLD }));
  await p.goto(URL); await p.waitForFunction(() => window.__kb && document.querySelector('#kart-places button'));
  await p.waitForTimeout(400);   // the pictures load
  const known = await p.evaluate((t) => __kb.TRACKS.some((q) => q.id === t), c.t);
  if (!known) { await ctx.close(); throw new Error(`${c.t} is not a track (an unknown place falls back to the first one silently)`); }
  const out = await p.evaluate(async ([c, RESV]) => {
    localStorage.setItem('kb_coach_kart', '5'); __kb.RES.kart = RESV;
    window.requestAnimationFrame = () => 0;   // the page's own loop never runs: every step is ours
    __kb.open('kart', { mode: c.m, place: c.t, skipCard: true }); dispatchEvent(new Event('resize'));
    await new Promise((r) => setTimeout(r, 150));
    const G = __kb.game, T = G.T;
    for (let i = 0; i < c.n; i++) { for (const k of G.karts) if (k.human) { const IN = __kb.IN[k.k], s2 = T.S[(k.idx + 14) % T.N], a = Math.atan2(s2.y - k.y, s2.x - k.x) - k.h, d = Math.atan2(Math.sin(a), Math.cos(a)); IN.steerOn = true; IN.steer = Math.max(-1, Math.min(1, d * 3)); } G.update(1 / 60); }
    const cv = document.getElementById('cv'), g = cv.getContext('2d');
    for (let i = 0; i < 2; i++) { g.setTransform(__kb.DPR, 0, 0, __kb.DPR, 0, 0); G.render(g, cv.clientWidth, cv.clientHeight); }
    return { t: G.t.toFixed(2), state: G.state };
  }, [c, RESV]);
  out.url = 'data:image/png;base64,' + (await p.screenshot({ type: 'png' })).toString('base64');
  await ctx.close(); return Object.assign(out, { errs });
}
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-accelerated-2d-canvas'] });
  const cmp = await (await b.newContext()).newPage(); let bad = 0;
  for (const c of CASES) {
    const A = await frame(b, 'old', c), B = await frame(b, 'new', c), tag = `${c.t}-${c.m}-${c.w}x${c.h}`;
    const r = await cmp.evaluate(async ([a, b2]) => {
      const load = (u) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = u; });
      const [ia, ib] = await Promise.all([load(a), load(b2)]), w = ia.width, h = ia.height;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, w, h).data; g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, w, h).data;
      const map = g.createImageData(w, h); let sum = 0, big = 0;
      for (let i = 0; i < da.length; i += 4) { const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3; sum += d; if (d > 24) big++; map.data[i] = map.data[i + 1] = map.data[i + 2] = 255 - Math.min(255, d * 4); map.data[i + 3] = 255; }
      g.putImageData(map, 0, 0);
      const side = document.createElement('canvas'), wide = w >= h; side.width = wide ? w : w * 3; side.height = wide ? h * 3 : h; const s = side.getContext('2d');
      s.drawImage(ia, 0, 0); s.drawImage(ib, wide ? 0 : w, wide ? h : 0); s.drawImage(cv, wide ? 0 : w * 2, wide ? h * 2 : 0);
      return { mean: +(sum / (w * h)).toFixed(2), big: +(big / (w * h) * 100).toFixed(2), png: side.toDataURL('image/png') };
    }, [A.url, B.url]);
    fs.writeFileSync(path.join(SHOTS, `kart-ab-${tag}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
    if (MAX && r.big > MAX) bad++;
    const errs = [...A.errs, ...B.errs];
    if (errs.length) bad++;
    console.log(`${tag.padEnd(24)} t=${A.t}/${B.t} · mean difference ${r.mean} of 255 · clearly different ${r.big}% of pixels${errs.length ? ' · ERR ' + errs.join(' | ') : ''}`);
  }
  await b.close();
  console.log(`\npictures: ${SHOTS}/kart-ab-*.png (old, new, where they differ)`);
  process.exit(bad ? 1 : 0);
})();
