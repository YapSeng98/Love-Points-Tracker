// What a 卡丁车 race frame costs the CPU: the committed kartbomb.html (git HEAD, or KB_REF=<commit>) against the working
// copy, on the same race. It counts the drawing thread's own CPU time (Performance.getMetrics ThreadTime, thread ticks),
// not the wall clock, so another program on the laptop delays a frame without adding to its count — where frame rates
// (kart-fps.js) swing by 20 fps from run to run on a busy laptop, this moves by a few percent (CLAUDE.md §7.39).
// The countdown runs with the CPU slowed 4× (the pictures a race wants are made the way a slow phone makes them), then the
// race is drawn frame by frame with a forced paint, the copies taking turns 30 frames at a time. Not what a frame costs
// in all: handing it to the screen (Commit) is left out, and so is the clock's 4× (a frame on the slow test is about four
// times this, plus the commit). Compare the two columns, not the numbers with the screen's 16.7 ms.
// Serve the repo first:  python3 -m http.server 8765   (or KB_URL=http://localhost:PORT/kartbomb.html)
//   node tools/kart-cost.js                 CASES=night:2p:844x390,beach:1p:390x844  RES=0.8 (the world's resolution, both)
//   RES2=0.65 node tools/kart-cost.js       also the working copy at another resolution (a third column)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const path = require('path'), { execSync } = require('child_process');
const URL = process.env.KB_URL || 'http://localhost:8765/kartbomb.html', REF = process.env.KB_REF || 'HEAD';
const OLD = execSync(`git show ${REF}:kartbomb.html`, { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 64 << 20 });
const CASES = (process.env.CASES || 'night:2p:844x390,autumn:2p:844x390,candy:2p:390x844,sky:2p:390x844,night:1p:844x390,beach:1p:390x844')
  .split(',').map((s) => { const [t, m, sz] = s.split(':'); const [w, h] = sz.split('x').map(Number); return { t, m, w, h }; });
const RESV = +(process.env.RES || 0.8), RES2 = +(process.env.RES2 || 0), CH = 30, ROUNDS = +(process.env.ROUNDS || 12);
async function open(b, old, c, res) {
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // the race re-seeded every frame, so both copies run the same race: the warm-up makes pictures with Math.random, and how
  // many it makes depends on the clock (kart-calls.js says the same)
  await p.addInitScript(() => { let s = 777; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; window.__seed = (v) => { s = v; }; });
  if (old) await p.route('**/kartbomb.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: OLD }));
  await p.goto(URL); await p.waitForFunction(() => window.__kb && document.querySelector('#kart-places button')); await p.waitForTimeout(300);
  const known = await p.evaluate((t) => __kb.TRACKS.some((q) => q.id === t), c.t); if (!known) throw new Error(`${c.t} is not a track (an unknown place falls back to the first one silently)`);
  await p.evaluate(async ([c, res]) => {
    localStorage.setItem('kb_coach_kart', '5'); window.requestAnimationFrame = () => 0;   // the page's own loop never runs: every frame is ours
    __kb.open('kart', { mode: c.m, place: c.t, skipCard: true }); __kb.RES.kart = res; dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 150));
    const G = __kb.game, T = G.T, cv = document.getElementById('cv'), g = cv.getContext('2d'), hc = document.getElementById('cvh').getContext('2d'); let fn = 0;
    window.__frame = (n) => { for (let i = 0; i < n; i++) {
      for (const k of G.karts) if (k.human) { const IN = __kb.IN[k.k], s2 = T.S[(k.idx + 14) % T.N], a = Math.atan2(s2.y - k.y, s2.x - k.x) - k.h, d = Math.atan2(Math.sin(a), Math.cos(a)); IN.steerOn = true; IN.steer = Math.max(-1, Math.min(1, d * 3)); }
      window.__seed(1000 + ++fn * 7919); G.update(1 / 60); g.setTransform(__kb.DPR, 0, 0, __kb.DPR, 0, 0); G.render(g, cv.clientWidth, cv.clientHeight); g.getImageData(0, 0, 1, 1); hc.getImageData(0, 0, 1, 1); } };   // (a one-pixel read paints what was drawn)
    window.__state = () => G.state;
  }, [c, res]);
  const cdp = await ctx.newCDPSession(p); await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (let i = 0; i < 400 && (await p.evaluate(() => window.__state())) !== 'race'; i++) await p.evaluate(() => window.__frame(5));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return { p, ctx, errs, cdp };
}
const tt = (m) => m.metrics.find((q) => q.name === 'ThreadTime').value;
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-accelerated-2d-canvas'] });
  console.log(`CPU ms a race frame (the mean of ${ROUNDS} turns of ${CH} frames; the middle turn in brackets): ${REF} against the working copy`);
  let errs = 0;
  for (const c of CASES) {
    const P = [await open(b, true, c, RESV), await open(b, false, c, RESV)]; if (RES2) P.push(await open(b, false, c, RES2));
    const out = P.map(() => []);
    for (let r = 0; r < ROUNDS; r++) for (let i = 0; i < P.length; i++) {
      const X = P[i], m0 = await X.cdp.send('Performance.getMetrics'); await X.p.evaluate((n) => window.__frame(n), CH); const m1 = await X.cdp.send('Performance.getMetrics');
      out[i].push((tt(m1) - tt(m0)) * 1000 / CH);
    }
    const st = (a) => { const s = a.slice().sort((x, y) => x - y); return { mean: a.reduce((q, x) => q + x, 0) / a.length, med: s[s.length >> 1] }; };
    const S = out.map(st), f = (s) => `${s.mean.toFixed(2)} [${s.med.toFixed(2)}]`, less = (s) => `${Math.round((1 - s.mean / S[0].mean) * 100)}% less`;
    const e = P.flatMap((X) => X.errs); errs += e.length;
    console.log(`${(c.t + ' ' + c.m + ' ' + c.w + 'x' + c.h).padEnd(22)} ${REF}@${RESV} ${f(S[0])} → working copy@${RESV} ${f(S[1])} (${less(S[1])})` + (S[2] ? ` · @${RES2} ${f(S[2])} (${less(S[2])})` : '') + (e.length ? '  ERR ' + e.join(' | ') : ''));
    for (const X of P) await X.ctx.close();
  }
  await b.close(); process.exit(errs ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
