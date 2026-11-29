// 卡丁车 on a slow phone, measured: a CPU-drawn canvas (the nearest thing to how Safari fills shapes) with the CPU slowed
// 4×, a bot steering your kart, the start card skipped but the countdown run as players have it (the countdown is when the
// pictures a race wants are made: G.warm). Every track, sideways and upright. Not pass/fail by default: frame rates on a
// busy laptop move by a few frames a second from run to run — compare runs, never trust one (CLAUDE.md §7.39).
// Serve the repo first:  python3 -m http.server 8765   (or KB_URL=http://localhost:PORT/kartbomb.html)
//   node tools/kart-fps.js                 TRACKS=night,autumn  SIZES=844x390  TWO=1 (two on one phone)
//   FAIL_UNDER=50 node tools/kart-fps.js   fails a run under 50 fps
//   KB_REF=HEAD node tools/kart-fps.js     the committed kartbomb.html (or any commit) instead of the working copy: before and
//                                          after on the same laptop, one run after the other
//   SETTLE=9000 node tools/kart-fps.js     how long to play before measuring (default 4.5 s): two on a phone step down from 2×
//                                          to 0.65×, a step a second at most, so 4.5 s can catch them halfway
// (A frame counter must start its clock at the first frame it counts: one started 600 ms early read 60 fps as 50.)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.env.KB_URL || 'http://localhost:8765/kartbomb.html', UNDER = +(process.env.FAIL_UNDER || 0), SETTLE = +(process.env.SETTLE || 4500);
const OLD = process.env.KB_REF ? require('child_process').execSync(`git show ${process.env.KB_REF}:kartbomb.html`, { cwd: require('path').join(__dirname, '..'), encoding: 'utf8', maxBuffer: 64 << 20 }) : null;
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-accelerated-2d-canvas'] });
  const sizes = (process.env.SIZES || '844x390,390x844').split(',').map((s) => s.split('x').map(Number));
  let tracks = null, low = 0; const all = [];
  for (const [w, h] of sizes) {
    for (let i = 0; i < (tracks ? tracks.length : 1); i++) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      if (OLD) await p.route('**/kartbomb.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: OLD }));
      await p.goto(URL); await p.waitForFunction(() => window.__kb && document.querySelector('#kart-places button'));
      if (!tracks) tracks = process.env.TRACKS ? process.env.TRACKS.split(',') : await p.evaluate(() => __kb.TRACKS.map((t) => t.id));
      const tr = tracks[i];
      const known = await p.evaluate((t) => __kb.TRACKS.some((q) => q.id === t), tr);
      if (!known) { console.log(`${tr}: not a track (an unknown place falls back to the first one silently)`); low++; await ctx.close(); continue; }
      await p.evaluate(([t, m]) => { localStorage.setItem('kb_coach_kart', '5'); __kb.open('kart', { mode: m, place: t, skipCard: true }); }, [tr, process.env.TWO ? '2p' : '1p']);
      await sleep(600);
      await p.evaluate(() => { const G = __kb.game, T = G.T;   // a bot steers your kart (every kart on the computer would end the race at once)
        const drive = (k) => { const IN = __kb.IN[k.k], s2 = T.S[(k.idx + 14) % T.N], a = Math.atan2(s2.y - k.y, s2.x - k.x) - k.h, d = Math.atan2(Math.sin(a), Math.cos(a)); IN.steerOn = true; IN.steer = Math.max(-1, Math.min(1, d * 3)); IN.drift = Math.abs(d) > 0.38 && !k.ice ? 1 : 0; };
        setInterval(() => { for (const k of G.karts) if (k.human) drive(k); }, 30); });
      await p.waitForFunction(() => __kb.game.state === 'race', null, { timeout: 15000 });
      await sleep(800);
      const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await sleep(SETTLE);   // (a phone that can't keep up steps its resolution down here: RES, a step a second at most)
      const r = await p.evaluate(() => new Promise((res) => { const fr = []; let first = 0, last = 0, n = 0; const f = (t) => { if (!first) first = last = t; else { fr.push(t - last); last = t; n++; } if (t - first < 5000) requestAnimationFrame(f); else { fr.sort((a, c) => a - c); res({ fps: +(n / ((last - first) / 1000)).toFixed(1), p95: +fr[Math.floor(fr.length * 0.95)].toFixed(1), worst: +fr[fr.length - 1].toFixed(0), dpr: __kb.DPR }); } }; requestAnimationFrame(f); }));
      all.push(r.fps); if (UNDER && r.fps < UNDER) low++;
      console.log(`${w}x${h} ${String(tr).padEnd(8)} ${r.fps} fps  p95 ${r.p95} ms  worst ${r.worst} ms  world drawn at ${r.dpr}×${errs.length ? '  ERR ' + errs[0] : ''}`);
      await ctx.close();
    }
  }
  await b.close();
  all.sort((a, c) => a - c);
  console.log(`\n${OLD ? process.env.KB_REF + ' · ' : ''}${all.length} runs · median ${all[all.length >> 1]} fps · lowest ${all[0]} fps${UNDER ? ` · under ${UNDER}: ${low}` : ''}`);
  process.exit(low ? 1 : 0);
})();
