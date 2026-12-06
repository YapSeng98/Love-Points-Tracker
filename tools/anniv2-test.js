// 💞 两周年 in the three games (CLAUDE.md §7.45): hidden until the second anniversary, then open for good; the 卡丁车 night
// city (比赛 just the two of you, 兜风, the river and its railings, your photos on the billboards), the 烟花炸弹 heart island,
// 一起回家's 两年的路 (six stretches, the cards between, a stretch again with every heart, the finale), the gold 「2」.
//
//   node tools/anniv2-test.js            (serve the repo on :8765 first, or APP_URL=http://localhost:PORT/index.html)
//   ONLY=gate,city,island,road,keep,fit  runs those sections
//
// Demo mode and a faked clock: no account, nothing on the live backend.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const KB_URL = APP_URL.replace(/index\.html.*$/, 'kartbomb.html');
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), want = (s) => !ONLY.length || ONLY.includes(s);
const BOT = fs.readFileSync(path.join(__dirname, 'coop-bot.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// test photos — obviously not the couple's (CLAUDE.md §7.258): coloured cards with a date on them
const PH = (h, d) => ({ id: 'p' + h, image: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220"><rect width="320" height="220" fill="hsl(${h},70%,72%)"/><text x="160" y="122" font-size="30" text-anchor="middle" fill="#fff">TEST ${d}</text></svg>`)}`, caption: '', date: d, by: 'char1' });
const PHOTOS = [PH(280, '2025-12-24'), PH(10, '2025-01-10'), PH(150, '2025-07-20'), PH(80, '2025-04-02'), PH(210, '2025-10-06'), PH(330, '2026-06-01')];   // not in date order
const seed = (start = '2024-12-24', photos = PHOTOS) => ({ mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries: {}, history: [], archive: [], letters: [], photos, goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '呆呆', petSpecies: 'dog', petExp: 0, petBase: 0, petEquipped: '', wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: start, categories: [], rewards: [], punishments: [], decorOwned: [], gameSaves: {} });

async function app(browser, { when = '2026-12-24T20:00:00', w = 390, h = 844, data = seed(), theme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'Asia/Singapore' });
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push(String(e.stack || e).slice(0, 300)));
  p.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|Failed to load resource|fonts\.g|ERR_|supabase/.test(m.text())) p.errs.push(m.text()); });
  await p.clock.setFixedTime(new Date(when + '+08:00'));
  await p.route(/open-meteo|supabase\.co/, (r) => r.abort());
  await p.addInitScript(([d, th]) => { if (sessionStorage.getItem('s')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d)); localStorage.setItem('theme_mode', th); localStorage.setItem('kb_coach_kart', '5'); localStorage.setItem('kb_coach_bomb', '5'); sessionStorage.setItem('s', '1'); }, [data, theme]);
  await p.goto(APP_URL); await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove()); await p.evaluate(() => App.demoMode()); await sleep(600);
  await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); });
  return { p, ctx };
}
async function kbFrame(p, game) {
  await p.evaluate((g) => App.openKB(g), game); await p.waitForSelector('body > .kb-root iframe');
  for (let i = 0; i < 100; i++) {
    const fr = p.frames().find((x) => /kartbomb\.html/.test(x.url()));
    if (fr) { try { if (await fr.evaluate(() => !!window.__kb && !!document.querySelector('#kart-places button'))) return fr; } catch (e) {} }
    await sleep(100);
  }
  return null;
}
async function coopHome(p) {
  await p.evaluate(() => App.openCoop('home'));
  await p.waitForFunction(() => window.CoopGames && document.querySelector('.cg-home'), null, { timeout: 15000 }); await sleep(500);
}
const panel = (p) => p.evaluate(() => ((document.querySelector('.cg-veil:not([hidden]) .cg-panel') || {}).textContent || '').replace(/\s+/g, ' ').trim());
const DRIVER = `(() => { const G = __kb.game, T = G.T; return (k) => { const IN = __kb.IN[k.k], s = T.S[(k.idx + 14) % T.N];
  const d = Math.atan2(Math.sin(Math.atan2(s.y - k.y, s.x - k.x) - k.h), Math.cos(Math.atan2(s.y - k.y, s.x - k.x) - k.h));
  IN.steerOn = true; IN.steer = Math.max(-1, Math.min(1, d * 3)); IN.drift = Math.abs(d) > 0.38 && !k.ice ? 1 : 0; if (k.item && k.roll <= 0) IN.itemHit = 1; }; })()`;

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });

  if (want('gate')) {
    console.log('\n1. Hidden until the second anniversary, then open for good');
    const { p, ctx } = await app(browser, { when: '2026-12-20T12:00:00' });
    const g = await p.evaluate(() => { const A = App._anvTest; return {
      eve: A.open('2026-12-23T23:59:00'), day: A.open('2026-12-24T00:00:00'), later: A.open('2027-06-01T09:00:00'), way: A.open('2031-12-24T09:00:00'),
      none: A.open('2026-12-24T09:00:00', ''), leap0: A.open('2026-02-27T23:59:00', '2024-02-29'), leap1: A.open('2026-02-28T00:00:00', '2024-02-29'),
      other0: A.open('2027-03-07T23:00:00', '2025-03-08'), other1: A.open('2027-03-08T00:00:00', '2025-03-08'),
      w0: A.week('2026-12-23T12:00:00'), w1: A.week('2026-12-24T00:00:00'), w8: A.week('2026-12-31T23:59:00'), w9: A.week('2027-01-01T00:00:00') }; });
    ok(!g.eve && g.day && g.later && g.way, `12-23 23:59 closed, 12-24 00:00 open, and it stays open (2027, 2031) (${JSON.stringify([g.eve, g.day, g.later, g.way])})`);
    ok(!g.none, 'no start date known: closed rather than a guess');
    ok(!g.leap0 && g.leap1 && !g.other0 && g.other1, 'another couple\'s date, and a 2/29 start (open on 02-28 in a year with no 29th)');
    ok(!g.w0 && g.w1 && g.w8 && !g.w9, `the keepsake week: 12-24 through 12-31, not 12-23, not 01-01 (${JSON.stringify([g.w0, g.w1, g.w8, g.w9])})`);
    await ctx.close();
    for (const [when, open] of [['2026-12-23T21:00:00', false], ['2026-12-24T00:05:00', true], ['2027-04-02T18:00:00', true]]) {
      const { p, ctx } = await app(browser, { when });
      const fr = await kbFrame(p, 'kart');
      const k = await fr.evaluate(() => ({ city: [...document.querySelectorAll('#kart-places button')].some((b) => b.dataset.kp === 'city'), host: window.parent.__kbHost.annivOpen(), places: __kb.placesOn().some((q) => q.id === 'anniv') }));
      await p.evaluate(() => App.closeKB()); await sleep(300);
      await coopHome(p);
      const road = await p.evaluate(() => !!document.querySelector('.cg-home [data-a="road2"]'));
      ok(k.city === open && k.places === open && k.host === open && road === open, `${when.slice(0, 16)}: 两周年夜城 ${k.city ? 'in' : 'not in'} the track list, the island ${k.places ? 'in' : 'not in'} the places, 两年的路 ${road ? 'on' : 'not on'} 一起回家's screen`);
      ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      await ctx.close();
    }
  }

  if (want('city')) {
    console.log('\n2. 🏎️ 两周年夜城');
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await p.goto(KB_URL + '?anniv'); await p.waitForFunction(() => window.__kb && document.querySelector('#kart-places button')); await sleep(400);
    const geo = await p.evaluate(() => {
      const def = __kb.TRACKS.find((t) => t.id === 'city'), T = __kb.buildTrack(def);
      const wetAt = (i) => { const s = T.S[i]; for (const lat of [-T.hw, 0, T.hw]) if (T.def.water(s.x - s.ty * lat, s.y + s.tx * lat)) return true; return false; };
      let runs = 0, prev = wetAt(T.N - 1), wet = 0, railed = 0;
      for (let i = 0; i < T.N; i++) { const w = wetAt(i); if (w && !prev) runs++; prev = w; if (w) { wet++; if (T.wallL[i] > T.hw && T.wallR[i] > T.hw) railed++; } }
      const zones = new Set(); for (let i = 0; i < T.N; i += 5) { const z = T.zoneAt(i); zones.add(z && typeof z === 'object' ? (z.id || z.k || z.name || JSON.stringify(z).slice(0, 12)) : z); }
      return { anniv: !!def.anniv, N: T.N, L: Math.round(T.L), bridges: runs, wet, railed, zones: [...zones].sort().join(','), bal: T.trees.some((t) => t.k === 'balloon2'), bills: T.trees.filter((t) => /^bill/.test(t.k)).length, banners: (T.banners || []).length };
    });
    ok(geo.anniv && geo.bridges === 2 && geo.wet > 0 && geo.railed === geo.wet, `the road crosses the river on two bridges, railed on both sides all the way over (${geo.railed}/${geo.wet} points)`);
    ok(geo.zones.split(',').length === 5 && geo.bal && geo.bills >= 4 && geo.banners >= 1, `five districts (${geo.zones}), the gold 「2」, ${geo.bills} billboards, 「两周年快乐」 banners`);
    // nobody drives into the river from a bridge: full lock into each railing at speed
    const rail = await p.evaluate(() => {
      const out = [];
      for (const steer of [-1, 1]) {
        __kb.open('kart', { mode: '1p', place: 'city', skipCard: true }); const G = __kb.game, T = G.T; G.state = 'race';
        const wet = (i) => { const s = T.S[i]; return T.def.water(s.x, s.y); };
        let i0 = 0; for (let i = 0; i < T.N; i++) if (wet(i) && wet((i + 4) % T.N)) { i0 = i; break; }
        const k = G.karts.find((q) => q.human), s = T.S[i0];
        for (const o of G.karts) if (o !== k) { o.x = -50; o.y = -50; }
        Object.assign(k, { x: s.x, y: s.y, h: s.ang, v: 22, vx: Math.cos(s.ang) * 22, vy: Math.sin(s.ang) * 22, idx: i0 });
        let splash = 0; for (let n = 0; n < 150; n++) { __kb.IN[k.k].steerOn = true; __kb.IN[k.k].steer = steer; G.update(1 / 60); if (k.rescue > 0) splash++; }
        out.push(splash); __kb.close();
      }
      return out;
    });
    ok(rail.every((n) => n === 0), `full lock left and right on a bridge: the railing holds, nobody splashes into the river (${rail.join(', ')} frames in the water)`);
    // 比赛: just the two of you; to the end
    const race = await p.evaluate((DRIVER) => {
      const field = (mode) => { __kb.open('kart', { mode, place: 'city', skipCard: true }); const ks = __kb.game.karts.map((k) => k.k).sort().join(','); __kb.close(); return ks; };
      const f1 = field('1p'), f2 = field('2p');
      __kb.open('kart', { mode: '1p', place: 'city', skipCard: true }); const G = __kb.game, drive = eval(DRIVER); G.state = 'count'; G.count = 0.01;
      const me = G.karts.find((k) => k.human); let t = 0;
      while (t < 240 && G.state !== 'end') { drive(me); G.update(1 / 60); t += 1 / 60; }
      const res = { f1, f2, state: G.state, done: me.done, places: G.karts.map((k) => k.place).sort().join(','), time: +me.time.toFixed(1), trip: !!G.trip };
      __kb.close(); return res;
    }, DRIVER);
    ok(race.f1 === 'cs,yy' && race.f2 === 'cs,yy', `比赛 is just the two of you — no 闷闷 — alone (${race.f1}) and two on a phone (${race.f2})`);
    ok(race.state === 'end' && race.done && race.places === '1,2' && !race.trip, `a race driven to the end: 3 laps in ${race.time} s, places 1 and 2, no 季节门 in the city`);
    // 兜风: only the humans, no finish, ever
    const cruise = await p.evaluate((DRIVER) => {
      __kb.open('kart', { mode: '1p', place: 'city', cruise: true, skipCard: true }); const G = __kb.game, drive = eval(DRIVER); G.state = 'count'; G.count = 0.01;
      const me = G.karts.find((k) => k.human); let t = 0, maxLap = 0;
      while (t < 200) { drive(me); G.update(1 / 60); t += 1 / 60; maxLap = Math.max(maxLap, me.lap); }
      const res = { cruise: !!G.cruise, karts: G.karts.map((k) => k.k).join(','), state: G.state, done: !!me.done, maxLap, idx: me.idx };
      __kb.close(); return res;
    }, DRIVER);
    ok(cruise.cruise && cruise.karts.split(',').length === 1 && cruise.state !== 'end' && !cruise.done && cruise.maxLap <= 1, `兜风: one kart (${cruise.karts}), 200 s of driving round and round, still going, never finished (lap held at ${cruise.maxLap})`);
    // the 季节门 never takes you to the city, and 兜风 only exists there — also on the wire
    const trips = await p.evaluate(() => { const seen = new Set(); for (const t of __kb.TRACKS.filter((x) => !x.anniv && !x.sky)) { __kb.open('kart', { mode: '1p', place: t.id, skipCard: true }); const tr = __kb.game.trip; if (tr) for (const o of tr.opts) seen.add(o.id); __kb.close(); } return [...seen]; });
    ok(trips.length > 2 && !trips.includes('city'), `the 季节门 on every other track opens onto ${trips.length} places, never the city`);
    const wire = await p.evaluate(() => ({ city: __kb.netOpts('kart', { place: 'city', cruise: true }), sakura: __kb.netOpts('kart', { place: 'sakura', cruise: true }), str: __kb.netOpts('kart', { place: 'city', cruise: 'yes' }), race: __kb.netOpts('kart', { place: 'city' }) }));
    ok(wire.city && !wire.sakura && !wire.str && wire.race, `on the wire: 兜风 on the city yes, on 樱花 or as junk no (${JSON.stringify(wire)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
    // in the app on the day: the billboards carry your oldest four photos, in date order
    {
      const { p, ctx } = await app(browser, { when: '2026-12-24T21:00:00', w: 844, h: 390 });
      const fr = await kbFrame(p, 'kart');
      await fr.evaluate(() => __kb.loadBills && __kb.loadBills());
      let bills = []; for (let i = 0; i < 30; i++) { bills = await fr.evaluate(() => __kb.bills()); if (bills.filter(Boolean).length === 4) break; await sleep(200); }
      const want4 = PHOTOS.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4).map((x) => x.image);
      ok(bills.length === 4 && bills.every((s, n) => s === want4[n]), `the four billboards: your four oldest photos, oldest first (${bills.filter(Boolean).length} loaded)`);
      ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      await ctx.close();
    }
  }

  if (want('island')) {
    console.log('\n3. 💣 The heart island');
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await p.goto(KB_URL + '?anniv'); await p.waitForFunction(() => window.__kb && document.querySelector('#bomb-places button')); await sleep(300);
    const map = await p.evaluate(() => {
      const PL = __kb.PLACES.find((q) => q.id === 'anniv'), M = __kb.MAPS.anniv, at = (c, r) => M[r][c];
      const H = M.join('').split('H').length - 1, starts = Object.values(PL.starts).map(([c, r]) => at(c, r));
      const counts = []; for (let n = 0; n < 200; n++) { __kb.open('bomb', { mode: 'coop', place: 'anniv', two: true, seed: 1000 + n * 7919 }); const G = __kb.game; counts.push([...G.loot.values()].filter((v) => v === 'lheart').length); __kb.close(); }
      return { goal: PL.goal, H, starts, lo: Math.min(...counts), hi: Math.max(...counts) };
    });
    ok(map.goal.type === 'collect' && map.goal.n === 24 && map.goal.item === 'lheart', 'the goal: 24 hearts together, one for every month');
    ok(map.H === 11 && map.lo === 26 && map.hi === 26, `${map.H} pink heart boxes and the rest in gift boxes: 26 hearts on every one of 200 layouts (24 and two to spare; ${map.lo}–${map.hi})`);
    ok(map.starts.every((ch) => ch === ' ' || ch === '.'), `both of you start on land, not in the pond (${JSON.stringify(map.starts)})`);
    const runs = [];
    for (let run = 0; run < 8; run++) runs.push(await p.evaluate(() => {
      __kb.close(); __kb.open('bomb', { mode: 'coop', place: 'anniv', two: true }); const G = __kb.game; G.paused = false; G.state = 'play'; document.getElementById('msg').hidden = true;
      G.test.setAI('cs', true); G.test.setAI('yy', true);
      let t = 0; while (t < 480 && G.state === 'play') { G.update(1 / 30); t += 1 / 30; }
      const r = { how: G.how || 'still playing', t: Math.round(t), hearts: G.candy }; __kb.close(); return r;
    }));
    const wins = runs.filter((r) => r.how === 'win');
    ok(wins.length >= 2, `two computers clear it ${wins.length} times in 8 (the bar is 2), in ${wins.map((r) => r.t + ' s').join(', ') || '—'}`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }

  if (want('road')) {
    console.log('\n4. 🤝 两年的路');
    const { p, ctx } = await app(browser, { when: '2026-12-24T20:00:00', w: 844, h: 390 });
    await coopHome(p);
    ok(await p.evaluate(() => !!document.querySelector('.cg-home [data-a="road2"]')), 'on 12-24 两年的路 is on 一起回家\'s screen');
    const st = await p.evaluate(() => { const T = CoopGames.test, out = [];
      for (let d = 1; d <= 6; d++) { T.closeStage(); T.startR(d, 'duo', true); const G = T.G; out.push({ d, name: G.L.spec.name, world: G.L.world.key, want: T.road2.ROAD2[d - 1].n }); }
      T.closeStage(); return { out, days: T.road2.days(), start: T.road2.start() }; });
    ok(st.out.every((s) => s.name.includes(s.want)) && new Set(st.out.map((s) => s.world)).size >= 5, `six stretches, each its own place: ${st.out.map((s) => s.name + '/' + s.world).join(' · ')}`);
    ok(st.days === 731 && st.start === '2024-12-24', `two years together counted the app's way: ${st.days} days from ${st.start}`);
    // the borders between stretches are LOCAL days (§2): in Singapore 03-23 is still the first stretch, 03-24 starts the second
    { const b = await app(browser, { when: '2026-12-24T20:00:00', data: seed('2024-12-24', [PH(10, '2025-03-23'), PH(200, '2025-03-24')]) });
      await coopHome(b.p);
      const got = await b.p.evaluate(() => [1, 2].map((d) => { const m = /src="([^"]+)"/.exec(CoopGames.test.road2.photo(d)); return m ? (decodeURIComponent(m[1]).match(/TEST [\d-]+/) || ['none'])[0] : 'none'; }));
      ok(got[0] === 'TEST 2025-03-23' && got[1] === 'TEST 2025-03-24', `a photo on a stretch's last day stays in it, the next day starts the next (${got.join(' · ')})`);
      await b.ctx.close(); }
    // the wire: a stretch goes over and comes back the same; a 7th is refused; a plain ♾️ run is untouched
    const wire = await p.evaluate(() => {
      const T = CoopGames.test, out = [];
      for (let d = 1; d <= 6; d++) { T.closeStage(); T.startR(d, 'duo', true); const w = T.endless.wire(), back = T.endless.fromWire(JSON.parse(JSON.stringify(w))); out.push(!!(back && back.spec.name === T.G.L.spec.name && back.spec.seq.join() === T.G.L.spec.seq.join() && back.run.anv === 1)); }
      T.closeStage(); T.startR(3, 'duo', true); const w7 = T.endless.wire(); w7.d = 7; const seventh = T.endless.fromWire(w7); T.closeStage();
      T.startE(4242, 2, 'duo'); const pw = T.endless.wire(); const plain = T.endless.fromWire(JSON.parse(JSON.stringify(pw))); T.closeStage();
      return { out, seventh, plain: !!(plain && !plain.run.anv) };
    });
    ok(wire.out.every(Boolean) && wire.seventh === null && wire.plain, `on the wire each stretch arrives exactly as sent (${wire.out.filter(Boolean).length}/6), a 7th is refused, a plain ♾️ run stays plain`);
    // between stretches: a card with when and where, a photo from those months, on by itself
    await p.evaluate(() => { CoopGames.test.closeStage(); CoopGames.test.startR(2, 'duo', false); }); await sleep(1200);
    await p.evaluate(() => CoopGames.test.winNow()); await sleep(3200);
    let t = await panel(p);
    const img = await p.evaluate(() => { const i = document.querySelector('.cg-veil:not([hidden]) .cg-panel img'); return i ? i.getAttribute('src') : ''; });
    ok(/走完了/.test(t) && /下一段/.test(t) && /继续走/.test(t), `a stretch walked: 「${t.slice(0, 60)}」`);
    ok(/TEST 2025-0[4-6]/.test(decodeURIComponent(img)), `…with the photo from that stretch's months (${(decodeURIComponent(img).match(/TEST [\d-]+/) || ['none'])[0]})`);
    await sleep(7800);
    const moved = await p.evaluate(() => CoopGames.test.G.run && CoopGames.test.G.run.d);
    ok(moved === 3, `…and it goes on to the next stretch by itself (now stretch ${moved})`);
    // out of hearts: this stretch again, with every heart
    await p.evaluate(() => { CoopGames.test.G.hp = 1; CoopGames.test.hurt(); });
    await p.waitForFunction(() => /爱心用完了/.test((document.querySelector('.cg-veil:not([hidden]) .cg-panel') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
    t = await panel(p);
    await p.click('.cg-veil:not([hidden]) .cg-panel [data-a="re"]'); await sleep(900);
    const again = await p.evaluate(() => ({ d: CoopGames.test.G.run.d, hp: CoopGames.test.G.hp }));
    ok(/再来一次/.test(t) && again.d === 3 && again.hp === 5, `out of hearts: 「${t.slice(0, 30)}」 → the same stretch again with every heart (stretch ${again.d}, ${again.hp} hearts) — never the end of the road`);
    // the finale: 两周年快乐, 731 days, +1 once, the gold 「2」
    const paid0 = await p.evaluate(() => App._cgPaidKeysTest('coop'));
    await p.evaluate(() => { CoopGames.test.closeStage(); CoopGames.test.startR(6, 'duo', false); }); await sleep(1200);
    await p.evaluate(() => CoopGames.test.winNow()); await sleep(4500);
    t = await panel(p);
    const after = await p.evaluate(() => ({ paid: App._cgPaidKeysTest('coop'), keep: JSON.parse(localStorage.getItem('anv_keep_cs') || '{}'), has: App._anvTest.has('coop') }));
    ok(/两周年快乐/.test(t) && /在一起 731 天/.test(t), `the end of the road: 「${t.slice(0, 50)}」`);
    ok(!(paid0 || []).includes('A2') && (after.paid || []).includes('A2'), `+1 the first time (key A2), for CS`);
    ok(after.keep.coop === '2026-12-24' && after.has, `the gold 「2」 for 一起回家, kept from 2026-12-24 (${JSON.stringify(after.keep)})`);
    const n0 = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).entries);
    await p.evaluate(() => { CoopGames.test.closeStage(); CoopGames.test.startR(6, 'duo', false); }); await sleep(1200);
    await p.evaluate(() => CoopGames.test.winNow()); await sleep(4500);
    const n1 = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).entries);
    const cnt = (e) => Object.values(e || {}).reduce((s, a) => s + a.filter((x) => /两年的路/.test(x.desc || '') && x.pts > 0).length, 0);
    ok(cnt(n1) === cnt(n0) && cnt(n0) >= 1, `walked again: no second +1 (${cnt(n0)} → ${cnt(n1)} love-point rows for it)`);
    // the bot walks every stretch, two on a phone and alone, with and without real hits
    await p.evaluate(() => CoopGames.test.closeStage()); await p.addScriptTag({ content: BOT });
    for (const mode of ['duo', 'solo']) for (const god of [true, false]) {
      const res = [];
      for (let d = 1; d <= 6; d++) res.push(await p.evaluate(([d, god, mode]) => window.__bot.playR(d, god, mode), [d, god, mode]));
      const okN = res.filter((r) => r.ok).length;
      ok(god ? okN === 6 : okN >= 5, `the bot, ${mode === 'duo' ? 'two on a phone' : 'one person'}${god ? '' : ', real hits'}: ${okN}/6 stretches walked${okN < 6 ? ' (' + res.filter((r) => !r.ok).map((r) => r.level + ' ' + r.why).join('; ') + ')' : ''}`);
    }
    ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    await ctx.close();
  }

  if (want('keep')) {
    console.log('\n5. 💞 The gold 「2」');
    for (const [when, inWeek] of [['2026-12-25T20:00:00', true], ['2027-01-02T20:00:00', false]]) {
      const { p, ctx } = await app(browser, { when });
      const r = await p.evaluate(() => { const A = App._anvTest; return { k1: A.keep('kart'), k2: A.keep('kart'), junk: A.keep('house'), has: A.has('kart'), bomb: A.has('bomb'), keep: JSON.parse(localStorage.getItem('anv_keep_cs') || '{}') }; });
      if (inWeek) ok(r.k1 && !r.k2 && !r.junk && r.has && !r.bomb && r.keep.kart === '2026-12-25', `${when.slice(0, 10)} (in the week): 卡丁车's 「2」 kept once, on its day (${JSON.stringify(r.keep)})`);
      else ok(!r.k1 && !r.has, `${when.slice(0, 10)} (after the week): nothing more is given`);
      if (inWeek) {
        await p.evaluate(() => App._anvTest.partner({ bomb: '2026-12-26' }));
        await p.evaluate(() => App.openGames()); await sleep(500);
        const badges = await p.evaluate(() => [...document.querySelectorAll('.mg-anv')].map((b) => (b.closest('[data-g]') || b.closest('button') || b.parentElement).textContent.replace(/\s+/g, '').slice(0, 12)));
        ok(badges.length === 2 && badges.some((x) => /卡丁车/.test(x)) && badges.some((x) => /烟花炸弹/.test(x)), `in 小游戏 the 「2」 is on 卡丁车 (yours) and 烟花炸弹 (YY's) — ${badges.length} cards wear it`);
        const m = await p.evaluate(() => App._progTest.merge({ anv: { kart: '2026-12-25' } }, { anv: { kart: '2026-12-24', bomb: '2026-12-26', house: '2026-12-24', coop: 'soon' } }));
        ok(JSON.stringify(m.anv) === JSON.stringify({ kart: '2026-12-24', bomb: '2026-12-26' }), `two devices meet: every game either has, each on the earlier day, junk dropped (${JSON.stringify(m.anv)})`);
      }
      ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      await ctx.close();
    }
  }

  if (want('fit')) {
    console.log('\n6. Every card fits, every screen, both themes');
    for (const [w, h, theme] of [[360, 740, 'light'], [390, 844, 'dark'], [844, 390, 'dark'], [1280, 800, 'light']]) {
      const { p, ctx } = await app(browser, { when: '2026-12-24T21:00:00', w, h, theme });
      await coopHome(p);
      const card = await p.evaluate(() => { const c = document.querySelector('.cg-home [data-a="road2"]'); const r = c.getBoundingClientRect(); return { r: [r.left, r.right], vw: innerWidth }; });
      const cards = [];
      for (const d of [1, 6]) {
        await p.evaluate((d) => { CoopGames.test.closeStage(); CoopGames.test.startR(d, 'duo', false); }, d); await sleep(1200);
        await p.evaluate(() => CoopGames.test.winNow()); await sleep(d === 6 ? 4500 : 3200);
        cards.push(await p.evaluate(() => { const el = document.querySelector('.cg-veil:not([hidden]) .cg-panel'); if (!el) return null; const r = el.getBoundingClientRect(), b = [...el.querySelectorAll('button')].map((x) => x.getBoundingClientRect()); return { fits: el.scrollHeight <= el.clientHeight + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1, buttons: b.every((x) => x.height >= 36 && x.bottom <= innerHeight + 1) }; }));
      }
      ok(card.r[0] >= 0 && card.r[1] <= card.vw + 0.5 && cards.every((c) => c && c.fits && c.buttons), `${w}×${h} ${theme}: the road's card on the screen, a stretch's card and the finale fit with their buttons (${JSON.stringify(cards)})`);
      ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      await ctx.close();
    }
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
