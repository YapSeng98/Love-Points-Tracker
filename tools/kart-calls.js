// What a 卡丁车 frame asks the canvas to do: every drawing call (fill, stroke, drawImage, text…) counted by method and by
// the line of kartbomb.html that made it, over 60 race frames after a countdown. On a CPU-drawn canvas the painting
// ("Commit" in a trace) costs per call far more than per pixel (CLAUDE.md §7.39), so this is the list to cut from:
// it found the road's wall pieces off the side of the view, drawn for nothing, 41% of a two-player frame's calls.
// Serve the repo first:  python3 -m http.server 8765   (or KB_URL=http://localhost:PORT/kartbomb.html)
//   node tools/kart-calls.js                CASE=night:2p:844x390 (track:1p|2p:WxH)  RES=1 (the world's resolution)
//   KB_REF=HEAD node tools/kart-calls.js    the committed kartbomb.html (or any commit) instead of the working copy
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const path = require('path'), { execSync } = require('child_process');
const URL = process.env.KB_URL || 'http://localhost:8765/kartbomb.html';
const OLD = process.env.KB_REF ? execSync(`git show ${process.env.KB_REF}:kartbomb.html`, { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 64 << 20 }) : null;
const C = (process.env.CASE || 'night:2p:844x390').split(':'), [W, H] = C[2].split('x').map(Number), RESV = +(process.env.RES || 1);
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-accelerated-2d-canvas'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // the race re-seeded every frame: the countdown's warm-up makes pictures with Math.random, and a seed shared with the
  // race would let how many it made (it runs for 6 ms of the clock a frame) change the race itself
  await p.addInitScript(() => { let s = 777; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; window.__seed = (v) => { s = v; }; });
  if (OLD) await p.route('**/kartbomb.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: OLD }));
  await p.goto(URL); await p.waitForFunction(() => window.__kb && document.querySelector('#kart-places button')); await p.waitForTimeout(300);
  const known = await p.evaluate((t) => __kb.TRACKS.some((q) => q.id === t), C[0]);
  if (!known) { console.log(`${C[0]} is not a track (an unknown place falls back to the first one silently)`); await b.close(); process.exit(1); }
  const out = await p.evaluate(async ([t, m, res]) => {
    localStorage.setItem('kb_coach_kart', '5'); window.requestAnimationFrame = () => 0;   // the page's own loop never runs: every frame is ours
    __kb.open('kart', { mode: m, place: t, skipCard: true }); __kb.RES.kart = res; dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 150));
    const G = __kb.game, T = G.T, cv = document.getElementById('cv'), g = cv.getContext('2d'); let fn = 0;
    const frame = () => { for (const k of G.karts) if (k.human) { const IN = __kb.IN[k.k], s2 = T.S[(k.idx + 14) % T.N], a = Math.atan2(s2.y - k.y, s2.x - k.x) - k.h, d = Math.atan2(Math.sin(a), Math.cos(a)); IN.steerOn = true; IN.steer = Math.max(-1, Math.min(1, d * 3)); }
      window.__seed(1000 + ++fn * 7919); G.update(1 / 60); g.setTransform(__kb.DPR, 0, 0, __kb.DPR, 0, 0); G.render(g, cv.clientWidth, cv.clientHeight); };
    for (let i = 0; i < 400 && G.state !== 'race'; i++) frame();
    for (let i = 0; i < 120; i++) frame();   // two seconds into the race
    const P = CanvasRenderingContext2D.prototype, M = ['fill', 'stroke', 'drawImage', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'putImageData', 'clip'];
    const byM = {}, byLine = {}; let on = false;
    for (const name of M) { const f = P[name]; P[name] = function (...a) {
      if (on && (this.canvas.id === 'cv' || this.canvas.id === 'cvh')) { const key = `${this.canvas.id} ${name}`; byM[key] = (byM[key] || 0) + 1;
        const st = new Error().stack.split('\n').slice(2).find((l) => /kartbomb\.html|hero3d/.test(l)) || '?', m2 = st.match(/at (\S+).*:(\d+):\d+\)?$/), lk = `${key} ← ${m2 ? m2[1] + ':' + m2[2] : st.trim()}`; byLine[lk] = (byLine[lk] || 0) + 1; }
      return f.apply(this, a); }; }
    on = true; for (let i = 0; i < 60; i++) frame(); on = false;
    return { byM: Object.entries(byM).sort((a, c) => c[1] - a[1]).map(([k, v]) => [k, v / 60]), byLine: Object.entries(byLine).sort((a, c) => c[1] - a[1]).slice(0, 30).map(([k, v]) => [k, v / 60]), total: Object.values(byM).reduce((s, x) => s + x, 0) / 60, res: __kb.RES.kart };
  }, [C[0], C[1], RESV]);
  console.log(`${OLD ? process.env.KB_REF + ' · ' : ''}${C.join(' ')}, the world at ${out.res}×: ${out.total.toFixed(0)} drawing calls a frame (#cv the world, #cvh the words)${errs.length ? '  ERR ' + errs[0] : ''}`);
  for (const [k, v] of out.byM) console.log(`  ${v.toFixed(1).padStart(7)}  ${k}`);
  console.log('  — by the line that made them —');
  for (const [k, v] of out.byLine) console.log(`  ${v.toFixed(1).padStart(7)}  ${k}`);
  await b.close(); process.exit(errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
