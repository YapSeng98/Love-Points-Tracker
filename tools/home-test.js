// 我们的家 in a browser, on demo data and a faked clock (CLAUDE.md §7.34).
//   python3 -m http.server 8765        then:  node tools/home-test.js
// (or APP_URL=http://localhost:PORT/index.html; add ?look=classic for 经典)
//
// The garden is a set of rules about days, so most of this is the calendar: a flower takes five
// waterings (three days when both of you water), one watering per person per pot per day, three dry
// days droop a growing plant and the watering that saves it doesn't count, a flower is picked once and
// is pet EXP +20 (小窝币 +10). Then every way to move (a tap anywhere on a floor, into the room and out of it, the
// stick, the keys, walls that are wall at the back and a doorway at the front, the stairs, further back drawn smaller
// and behind the furniture, a view that follows you through a bigger house), the upgrades and festival pieces paid from the one wallet, the
// festivals arriving by date, a save whose answer is lost on the way back, actions kept when the
// network is down, and the screen at 360–1280 in both themes and with reduced motion. And the two of you together
// (§12): 💞 互动 — 抱抱 亲亲 击掌 牵手, walking up to each other first and facing each other — hand in hand with whoever
// walks leading, walking round the furniture instead of through it, and the house's own life (birds by day,
// fireflies at night, butterflies in spring, a clock that keeps the phone's time, none of it under reduced motion). §14 is the
// night sky: stars that twinkle, the real moon, 流星 worked out the same on both phones, the real meteor showers, a wish.
// §15 is 🔊 小音箱 · 💻 小电脑 · 🎹 小钢琴: the songs, where you stand, the music box, the computer's screen, the keys.
// Two phones are tools/home-live-test.js. BROWSER=webkit runs it all in WebKit (the iPhone's engine).

const { chromium, webkit } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path'), os = require('os');
const WEBKIT = process.env.BROWSER === 'webkit';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), want = (n) => !ONLY.length || ONLY.includes(String(n));   // ONLY=2,7 runs those sections
function launch() {
  if (!WEBKIT) return chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  // this playwright-core expects a different WebKit build than the one installed, so name it (CLAUDE.md §7.31)
  const dir = path.join(os.homedir(), 'Library/Caches/ms-playwright'), wk = fs.readdirSync(dir).find(d => d.startsWith('webkit-'));
  return webkit.launch({ executablePath: path.join(dir, wk, 'pw_run.sh') });
}
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const SHOTS = process.env.SHOTS || '/tmp';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const own = (ids) => ids.map((id, n) => ({ id: 'h' + n, itemId: id, owner: 'char1', itemName: id, itemIcon: '', ptsSpent: 0 }));
function seed({ exp = 0, owned = [], save = null, entries = {} } = {}) {
  return {
    mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries, history: [], archive: [], letters: [], photos: [],
    goalName: '', goalIcon: '🎯', goalTarget: 0,
    petName: '呆呆', petSpecies: 'dog', petExp: exp, petBase: 0,
    petEquipped: JSON.stringify({ p: '', m: '', o: '', it: ['ag,16,30', 'aa,16,87', 'ab,78,87', 'ae,44,72'] }),
    wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24',
    categories: [], rewards: [], punishments: [], decorOwned: own(owned), gameSaves: save ? { home: save } : {},
  };
}
// 1600 points this month: the pet's EXP is 1600 and the wallet 800 小窝币
const POINTS = (n = 1600) => ({ '2026-11': [{ id: 'e1', catId: '', catName: '测试', icon: '🧪', pts: n, desc: 'test', charId: 'char1', month: '2026-11', date: '2026-11-01' }] });

async function open(browser, { when = '2026-11-25T15:00:00', theme = 'light', w = 390, h = 844, data = seed(), reduced = false, hinted = true, touch = true, mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2, hasTouch: touch, ...(mobile ? { isMobile: true } : {}), reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/open-meteo|Failed to load resource|fonts\.g|ERR_CONNECTION/.test(m.text())) errs.push(m.text()); });
  await p.clock.setFixedTime(new Date(when + '+08:00'));
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.addInitScript(([d, th, hn]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.clear();
    localStorage.setItem('love_score_data', JSON.stringify(d));
    localStorage.setItem('theme_mode', th);
    if (hn) localStorage.setItem('hm_hinted', '1');
    sessionStorage.setItem('seeded', '1');
  }, [data, theme, hinted]);
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove());
  await p.evaluate(() => App.demoMode()); await sleep(450);
  await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); });
  return { p, ctx, errs };
}
const enter = async (p) => { await p.evaluate(() => App.openHome()); await p.waitForFunction(() => !!(window.HomeGame && HomeGame.test.state()), null, { timeout: 15000 }); await sleep(300); };
const st = (p) => p.evaluate(() => HomeGame.test.state());
const idle = (p) => p.waitForFunction(() => { const s = HomeGame.test.state(); return s && !s.pending && !s[s.me].path; }, null, { timeout: 15000 }).then(() => true, () => false);
const toast = (p) => p.evaluate(() => document.querySelector('.hm-toast')?.textContent || '');
const saved = async (p) => (JSON.parse(await p.evaluate(() => localStorage.getItem('love_score_data'))).gameSaves || {}).home || null;
const at = async (p, iso) => { await p.clock.setFixedTime(new Date(iso + '+08:00')); await p.evaluate(() => { App._tickTest(); HomeGame.test.tick(); }); await sleep(120); };
const potXY = (p, i) => p.evaluate((i) => { const r = document.querySelector(`.hm-pot[data-i="${i}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * .6]; }, i);
const tapPot = async (p, i) => { await settle(p); const [x, y] = await potXY(p, i); await p.mouse.click(x, y); };
// the house is full screen: a place in the house (x in units, y in %) → where it is on the screen right now
const screenAt = (p, x, y) => p.evaluate(([x, y]) => { const s = HomeGame.test.state(), b = document.querySelector('.hm-band').getBoundingClientRect(); return [b.left + (x - s.camX) * s.W / 100, b.top + y / 100 * s.H]; }, [x, y]);
// the menus open sheets (one at a time); walking to the garden or back is a button in 🌱 花园
const sheet = async (p, kind) => { if (await p.evaluate(() => !!document.querySelector('.hm-sheet'))) await p.click('.hm-sheet [data-a="close-sheet"]'); await p.click(`[data-sheet="${kind}"]`); await sleep(150); };
// the view eases after you: wait until it has stopped moving before measuring where things are on screen
const settle = async (p) => { let last = null; for (let k = 0; k < 40; k++) { const c = await p.evaluate(() => HomeGame.test.state().camX); if (last !== null && Math.abs(c - last) < .01) return; last = c; await sleep(120); } };
const go = async (p, where) => { await sheet(p, 'garden'); await p.click(`.hm-sheet [data-go="${where}"]`); };

(async () => {
  const browser = await launch();
  console.log(WEBKIT ? '(WebKit)' : '(Chrome)');

  if (want(1)) {
  console.log('\n1. The rules on their own');
  {
    const { p, ctx, errs } = await open(browser);
    await enter(p);
    const r = await p.evaluate(() => {
      const T = HomeGame.test, g = (w, today) => T.grow({ seed: 'daisy', at: '2026-11-01', w }, today);
      const days = (n, bits = 1, from = 1) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-11-${String(from + i).padStart(2, '0')}`, bits]));
      return {
        alone: [1, 2, 3, 4, 5].map(n => g(days(n), `2026-11-0${n}`).stage),
        both: [1, 2, 3].map(n => g(days(n, 3), `2026-11-0${n}`).stage),
        mixed: g({ '2026-11-01': 3, '2026-11-02': 1, '2026-11-03': 2 }, '2026-11-03').stage,
        dry2: g(days(1), '2026-11-03').wilted, dry3: g(days(1), '2026-11-04').wilted,
        revive: g({ '2026-11-01': 1, '2026-11-04': 1 }, '2026-11-04'), after: g({ '2026-11-01': 1, '2026-11-04': 1, '2026-11-05': 1 }, '2026-11-05').stage,
        bloomDry: g(days(5), '2026-11-30'), seedDry: T.grow({ seed: 'daisy', at: '2026-11-01', w: {} }, '2026-11-30'),
        ahead: g({ '2026-11-01': 1, '2026-11-02': 1 }, '2026-11-01').stage,
        // the actions
        plantFull: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: {} }], picked: 0 }, { t: 'plant', pot: 0, seed: 'rose', id: 'b', who: 'char1', date: '2026-11-01' }),
        plantBad: T.apply({ pots: [], picked: 0 }, { t: 'plant', pot: 0, seed: 'nonsense', id: 'b', who: 'char1', date: '2026-11-01' }),
        water1: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: {} }], picked: 0 }, { t: 'water', pot: 0, id: 'a', who: 'char2', date: '2026-11-01' }),
        water2: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: { '2026-11-01': 2 } }], picked: 0 }, { t: 'water', pot: 0, id: 'a', who: 'char2', date: '2026-11-01' }),
        waterBoth: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: { '2026-11-01': 2 } }], picked: 0 }, { t: 'water', pot: 0, id: 'a', who: 'char1', date: '2026-11-01' }),
        waterOld: T.apply({ pots: [{ id: 'new', seed: 'daisy', w: {} }], picked: 0 }, { t: 'water', pot: 0, id: 'old', who: 'char1', date: '2026-11-01' }),
        waterBloom: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: days(5) }], picked: 0 }, { t: 'water', pot: 0, id: 'a', who: 'char2', date: '2026-11-06' }),
        pickEarly: T.apply({ pots: [{ id: 'a', seed: 'daisy', w: days(4) }], picked: 0 }, { t: 'pick', pot: 0, id: 'a', who: 'char1', date: '2026-11-04' }),
        pick: T.apply({ pots: [{ id: 'a', seed: 'tulip', w: days(5) }], picked: 2, album: { tulip: 1 } }, { t: 'pick', pot: 0, id: 'a', who: 'char2', date: '2026-11-05' }),
      };
    });
    ok(JSON.stringify(r.alone) === '[1,2,3,4,5]', `alone: one step a day, a flower on day 5 ${JSON.stringify(r.alone)}`);
    ok(JSON.stringify(r.both) === '[2,4,5]', `both every day: two steps a day, a flower on day 3 ${JSON.stringify(r.both)}`);
    ok(r.mixed === 4, `both, then one, then the other: 2 + 1 + 1 = ${r.mixed}`);
    ok(!r.dry2 && r.dry3, 'two dry days are fine, the third droops it');
    ok(!r.revive.wilted && r.revive.stage === 1 && r.after === 2, `the watering that saves a droopy plant doesn't grow it; the next one does (${r.revive.stage} → ${r.after})`);
    ok(r.bloomDry.stage === 5 && !r.bloomDry.wilted, 'a flower waits to be picked however long it takes — it never droops');
    ok(r.seedDry.stage === 0 && !r.seedDry.wilted, 'a seed nobody has watered yet waits too');
    ok(r.ahead === 1, 'a watering dated after today (the partner\'s clock is ahead) waits for its day');
    ok(r.plantFull === null && r.plantBad === null, 'a pot can\'t be planted twice, or with a seed that doesn\'t exist');
    ok(r.water1 && r.water1.pots[0].w['2026-11-01'] === 2 && r.water2 === null, 'one watering per person per pot per day');
    ok(r.waterBoth && r.waterBoth.pots[0].w['2026-11-01'] === 3, '…and the other person\'s watering joins it');
    ok(r.waterOld === null, 'watering a planting that has been picked (and replanted) does nothing');
    ok(r.waterBloom === null, 'a flower needs no more water');
    ok(r.pickEarly === null, 'a bud can\'t be picked');
    ok(r.pick && r.pick.picked === 3 && r.pick.album.tulip === 2 && r.pick.pots[0] === null && JSON.stringify(r.pick.log[0]) === '["2026-11-05","char2","tulip","a"]', 'picking: one more flower, the album, who picked which planting, an empty pot');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(2)) {
  console.log('\n2. A week in the garden, by tapping');
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ entries: POINTS() }) });
    ok(await p.evaluate(() => /一起走进家里/.test(document.getElementById('hm-home-sub')?.textContent || '')), 'the home card invites them in');
    await p.evaluate(() => App.nav('together')); await sleep(300);   // the tile is on 一起 (§7.36)
    await p.click('#hm-home'); await p.waitForFunction(() => !!(window.HomeGame && HomeGame.test.state()), null, { timeout: 15000 }); await sleep(300);
    ok(await p.evaluate(() => document.documentElement.classList.contains('game-cover')), 'the app behind holds still while the house is open (game-cover)');
    const coin0 = await p.evaluate(() => App._coinTest());
    ok(coin0.exp === 1600 && coin0.balance === 800, `pet EXP ${coin0.exp}, 🪙 ${coin0.balance}`);
    // the blue chip under the menus always says what you can do next, and one tap does it
    ok(await p.evaluate(() => /还有空花盆/.test(document.querySelector('.hm-todo').textContent)), `the next-thing chip: 「${await p.evaluate(() => document.querySelector('.hm-todo').textContent)}」`);
    await p.click('.hm-todo', { force: true }); await sleep(250);   // (it bounces when it has news; a finger doesn't wait for that)
    ok(await p.evaluate(() => !!document.querySelector('.hm-sheet .hm-seed')), '…and tapping it opens the seeds for that pot');
    const seeds = await p.evaluate(() => [...document.querySelectorAll('.hm-seed')].map(b => [b.dataset.seed, !b.disabled]));
    ok(JSON.stringify(seeds.filter(s => s[1]).map(s => s[0])) === '["daisy","sunflower"]', `a new garden can plant 小雏菊 and 向日葵 (${seeds.filter(s => s[1]).map(s => s[0])})`);
    await p.keyboard.press('Escape'); await sleep(150);
    ok(await p.evaluate(() => !document.querySelector('.hm-sheet') && !!document.querySelector('.hm-root')), 'Esc closes the seed sheet first, not the house');
    // walk to the garden; then a tap NEAR a pot counts, not only on its drawing
    await go(p, 'garden'); await idle(p); await settle(p);
    const [px, py] = await potXY(p, 0);
    await p.mouse.click(px + 18, py - 40); await sleep(250);
    ok(await p.evaluate(() => !!document.querySelector('.hm-sheet .hm-seed')), 'a tap a thumb away from an empty pot opens the seeds too');
    await p.click('.hm-seed[data-seed="daisy"]'); await idle(p);
    let s = await st(p);
    ok(s.pots[0].seed === 'daisy' && s.pots[0].stage === 0 && s.pots[0].thirsty, 'planted: a seed, asking for water');
    const stand = s.cs.x;
    ok(Math.abs(stand - 13) > 5, `CS stands beside the pot, not in front of it (pot 13, CS ${stand.toFixed(1)})`);
    ok(await p.evaluate(() => document.querySelector('.hm-pot[data-i="0"]').classList.contains('hm-thirsty')), 'a thirsty pot glows');
    await tapPot(p, 0); await idle(p);
    s = await st(p);
    ok(s.pots[0].stage === 1 && s.pots[0].mine && !s.pots[0].thirsty, 'watered: a sprout, and the glow stops for today');
    await tapPot(p, 0); await sleep(300);
    ok(/今天浇过这盆了/.test(await toast(p)) && (await st(p)).pots[0].stage === 1, `the same day again: 「${await toast(p)}」 and nothing grows`);
    for (const d of ['26', '27', '28']) { await at(p, `2026-11-${d}T09:00:00`); await tapPot(p, 0); await idle(p); }
    s = await st(p);
    ok(s.pots[0].stage === 4 && s.today === '2026-11-28', `four days, four steps: a bud (${s.pots[0].stage})`);
    await at(p, '2026-12-01T09:00:00');
    s = await st(p);
    ok(s.pots[0].wilted && await p.evaluate(() => document.querySelector('.hm-pot[data-i="0"]').classList.contains('hm-wilt')), 'three dry days: it droops');
    ok(await p.evaluate(() => /🥀 有 1 盆花蔫了/.test(document.querySelector('.hm-todo').textContent)), `…and the chip puts that first: 「${await p.evaluate(() => document.querySelector('.hm-todo').textContent)}」`);
    await sheet(p, 'garden');
    ok(await p.evaluate(() => /蔫了/.test(document.querySelector('.hm-sheet .hm-prow[data-pot="0"]').textContent)), 'the 🌱 花园 sheet says so');
    await p.click('.hm-sheet [data-a="close-sheet"]');
    await tapPot(p, 0); await idle(p);
    s = await st(p);
    ok(!s.pots[0].wilted && s.pots[0].stage === 4, 'watered: it stands up again, but doesn\'t grow today');
    await at(p, '2026-12-02T09:00:00'); await tapPot(p, 0); await idle(p);
    s = await st(p);
    ok(s.pots[0].bloom, 'the next day: a flower');
    await p.evaluate(() => App.closeHome()); await sleep(300);
    ok(await p.evaluate(() => /花开了 1 盆/.test(document.getElementById('hm-home-sub').textContent)), `the home card says a flower is waiting: 「${await p.evaluate(() => document.getElementById('hm-home-sub').textContent)}」`);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('game-cover') && !document.querySelector('.hm-root')), 'closing removes the house and lets the app move again');
    await enter(p);
    await tapPot(p, 0); await idle(p);
    s = await st(p);
    const sv = await saved(p);
    ok(s.pots[0].empty && s.view.picked === 1 && s.view.album.daisy === 1, 'picked: one flower in the album, the pot empty');
    ok(sv && sv.data.picked === 1 && sv.data.album.daisy === 1 && sv.data.log.length === 1, `…and saved (rev ${sv && sv.rev})`);
    const coin1 = await p.evaluate(() => App._coinTest());
    ok(coin1.exp === coin0.exp + 20 && coin1.balance === coin0.balance + 10, `pet EXP +20, 小窝币 +10 (${coin0.exp} → ${coin1.exp}, 🪙 ${coin0.balance} → ${coin1.balance})`);
    ok(await p.evaluate((n) => document.querySelector('.hm-coins').textContent.includes(String(n)), coin1.balance), `…and the house's own 🪙 shows ${coin1.balance} at once`);
    ok(/收了一朵小雏菊/.test(await toast(p)), `「${await toast(p)}」`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(3)) {
  console.log('\n3. Seeds open up as flowers are picked, and with the festivals');
  {
    const save = (picked) => ({ data: { v: 1, pots: [], picked, album: { daisy: picked }, log: [], pos: {} }, rev: 3 });
    for (const [picked, when, want, not] of [
      [3, '2026-11-25T12:00:00', ['tulip'], ['hydrangea', 'rose', 'pumpkin']],
      [15, '2026-11-25T12:00:00', ['tulip', 'hydrangea', 'lavender', 'moon'], ['rose', 'peach']],
      [0, '2027-02-10T12:00:00', ['rose', 'peach'], ['tulip', 'pumpkin']],
      [0, '2026-10-24T12:00:00', ['pumpkin'], ['rose', 'poin']],
      [0, '2026-12-20T12:00:00', ['poin', 'eternal'], ['pumpkin']],
      [0, '2026-12-31T12:00:00', ['eternal'], ['poin']],
      [0, '2027-01-02T12:00:00', [], ['eternal', 'poin']],
    ]) {
      const { p, ctx } = await open(browser, { when, data: seed({ save: save(picked) }) });
      await enter(p);
      const states = await p.evaluate(() => Object.fromEntries(Object.keys(HomeGame.test.SEEDS).map(k => [k, HomeGame.test.seedState(k).ok])));
      ok(want.every(k => states[k]) && not.every(k => !states[k]), `${when.slice(0, 10)}, ${picked} picked: ${want.join(' ') || '(no festival seed)'} open; ${not.join(' ')} not`);
      await ctx.close();
    }
  }
  }

  if (want(4)) {
  console.log('\n4. Every way to move: anywhere on a floor, smaller further back, round by the doorways, up the stairs');
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: ['hm_lv2', 'hm_lv3'] }) });
    await enter(p);
    let s = await st(p);
    const geo = await p.evaluate(() => HomeGame.test.geo());
    const [B0, F0] = geo.band[0], PY = geo.passY[0];
    ok(s.lv === 3 && s.pots.length === 6 && geo.floors.length === 2, 'Lv3: two floors, six pots');
    // a tap in the air over the garden walks to the back of the lawn under it (the pots and the lawn still work)
    await p.evaluate(() => HomeGame.test.teleport(30, 0)); await sleep(300);
    const [tx, ty] = await screenAt(p, 21, 60);
    await p.mouse.click(tx, ty); await idle(p);
    s = await st(p);
    ok(Math.abs(s.cs.x - 21) < 2 && s.cs.where === '花园' && Math.abs(s.cs.y - B0) < .4 && !(await p.evaluate(() => !!document.querySelector('.hm-sheet'))), `a tap in the air over the garden walks to the back of the lawn under it (${s.cs.x.toFixed(1)}, ${s.cs.y.toFixed(1)})`);
    // into the room and out of it
    await p.evaluate(() => HomeGame.test.teleport(60, 0)); await sleep(200); await settle(p);
    let [cx, cy] = await screenAt(p, 70, B0 + .6);
    await p.mouse.click(cx, cy); await idle(p);
    const back = await st(p);
    [cx, cy] = await screenAt(p, 70, F0 - .3);
    await p.mouse.click(cx, cy); await idle(p);
    const front = await st(p);
    ok(back.cs.where === '客厅' && Math.abs(back.cs.y - (B0 + .6)) < .5 && Math.abs(front.cs.y - (F0 - .3)) < .5, `a tap walks to that spot, how far back included (y ${back.cs.y.toFixed(1)} → ${front.cs.y.toFixed(1)})`);
    ok(back.cs.s < front.cs.s - .15 && back.cs.z < front.cs.z, `further back is drawn smaller and further behind (${back.cs.s.toFixed(2)} at the back, ${front.cs.s.toFixed(2)} at the front)`);
    // the furniture: the two of you are drawn in front of it wherever you stand, behind it or in front (「the characters always front」)
    const sofa = await p.evaluate(() => { const e = [...document.querySelectorAll('.hm-props .hm-thing')].find(e => /_sofa2$/.test(e.dataset.dz || '')); return e ? { x: parseFloat(e.style.left), y: parseFloat(e.style.top), z: +e.style.zIndex } : null; });
    await p.evaluate(([x, y]) => HomeGame.test.teleport(x, 0, y), [sofa.x, sofa.y - 1.6]); await sleep(150);
    const behind = (await st(p)).cs.z;
    await p.evaluate(([x, y]) => HomeGame.test.teleport(x, 0, y), [sofa.x, sofa.y + 1.6]); await sleep(150);
    const before = (await st(p)).cs.z;
    ok(sofa && behind > sofa.z && before > sofa.z && behind < before, `in front of the 客厅's sofa from behind it and in front of it (sofa z ${sofa.z} < you ${behind} / ${before})`);
    // walls: the back part stops you; the doorway at the front lets you through
    await p.evaluate(([y]) => HomeGame.test.teleport(88, 0, y), [B0 + .4]); await sleep(150);
    await p.evaluate(() => HomeGame.test.hold(1, 0)); await sleep(900); await p.evaluate(() => HomeGame.test.stop()); await sleep(200);
    const stopped = await st(p);
    await p.evaluate(([y]) => HomeGame.test.teleport(88, 0, y), [F0 - .5]); await sleep(150);
    await p.evaluate(() => HomeGame.test.hold(1, 0)); await sleep(900); await p.evaluate(() => HomeGame.test.stop()); await sleep(200);
    const through = await st(p);
    ok(stopped.cs.x < 92 && stopped.cs.where === '客厅' && through.cs.x > 93, `at the back the wall stops you (x ${stopped.cs.x.toFixed(1)}); at the front you go through the doorway (x ${through.cs.x.toFixed(1)}, ${through.cs.where})`);
    // a tap from the back of one room to the back of another goes round by the doorways
    // (from x 70: behind the 客厅's own sofa the first step is round the sofa, not forward — the furniture is real now)
    // (the back of the kitchen is behind its table, where nobody can stand since 2026-11-30: the nearest place you can is the goal)
    await p.evaluate(([y]) => HomeGame.test.teleport(70, 0, y), [B0 + .4]); await sleep(150);
    const KT = await p.evaluate(([y]) => HomeGame.test.nearFree(0, 120, y), [B0 + .4]);
    const r = await p.evaluate(([x, y]) => HomeGame.test.route(x, y, 0), KT);
    // (round the sofa and the kitchen table on the way: what matters is out through the front, every wall crossed in its doorway)
    const wl = (await p.evaluate(() => HomeGame.test.geo().walls[0])).filter(w => w > 70 && w < 120), pts = [{ x: 70, y: B0 + .4 }, ...r], cross = [];
    for (let i = 1; i < pts.length; i++) for (const w of wl) { const a = pts[i - 1], b = pts[i]; if ((a.x - w) * (b.x - w) < 0) cross.push(a.y + (b.y - a.y) * (w - a.x) / (b.x - a.x)); }
    const end = r[r.length - 1], dup = r.some((q, i) => i && Math.hypot(q.x - r[i - 1].x, q.y - r[i - 1].y) < .3);
    ok(r[0].y >= PY && cross.length === wl.length && cross.every(y => y >= PY - .01) && Math.abs(end.y - KT[1]) < .01 && Math.abs(end.x - KT[0]) < .01 && !dup, `the back of the 客厅 → the back of the kitchen: forward to the doorways, along, and back (${r.map(q => q.x.toFixed(0) + ',' + q.y.toFixed(0)).join(' → ')})`);
    await p.evaluate(([x, y]) => HomeGame.test.walk(x, 0, y), KT); await idle(p);
    s = await st(p);
    ok(s.cs.where === '厨房' && Math.abs(s.cs.x - KT[0]) < .5 && Math.abs(s.cs.y - KT[1]) < .5, `…and gets there (${s.cs.where} ${KT.join(', ')})`);
    // the stick: eight ways
    await p.evaluate(() => HomeGame.test.teleport(66, 0)); await sleep(150); await settle(p);
    const joy = await p.locator('.hm-joy').boundingBox();
    const jx = joy.x + joy.width / 2, jy = joy.y + joy.height / 2;
    let s0 = (await st(p)).cs;
    await p.mouse.move(jx, jy); await p.mouse.down(); await p.mouse.move(jx + joy.width * .45, jy, { steps: 4 }); await sleep(800);
    const right = (await st(p)).cs;
    await p.mouse.move(jx, jy - joy.height * .45, { steps: 4 }); await sleep(600);
    const up = (await st(p)).cs;
    await p.mouse.move(jx - joy.width * .4, jy + joy.height * .4, { steps: 4 }); await sleep(500);
    const diag = (await st(p)).cs;
    await p.mouse.up(); await sleep(500);
    const let1 = (await st(p)).cs; await sleep(400);
    const let2 = (await st(p)).cs;
    ok(right.hold && right.hold[0] === 1 && right.hold[1] === 0 && right.x > s0.x + 8, `pushing the stick right walks right (${s0.x.toFixed(1)} → ${right.x.toFixed(1)})`);
    ok(up.hold && up.hold[1] === -1 && up.y < right.y - 2, `pushing it up walks into the room (y ${right.y.toFixed(1)} → ${up.y.toFixed(1)})`);
    ok(diag.hold && diag.hold[0] === -1 && diag.hold[1] === 1 && diag.y > up.y && diag.x < up.x, 'down-left walks out and left at once');
    ok(!let1.hold && Math.abs(let2.x - let1.x) < .5 && Math.abs(let2.y - let1.y) < .3 && await p.evaluate(() => document.querySelector('.hm-joy-k').style.transform === ''), 'letting go stops, and the knob goes back to the middle');
    // the view follows you through a house wider than the screen
    await p.evaluate(() => HomeGame.test.hold(1, 0)); await sleep(2200); await p.evaluate(() => HomeGame.test.stop()); await settle(p);
    s = await st(p);
    ok(s.camX > 0, `a house wider than the screen: the view followed (camX ${s.camX.toFixed(1)})`);
    const onScreen = await p.evaluate(() => { const r = document.querySelector('.hm-ch.hm-me').getBoundingClientRect(), sc = document.querySelector('.hm-scene').getBoundingClientRect(); return r.left >= sc.left - 2 && r.right <= sc.right + 2; });
    ok(onScreen, 'CS stays on screen');
    // upstairs and down
    await p.click('.hm-pad[data-go="up"]'); await idle(p);
    s = await st(p);
    ok(s.cs.f === 1 && /卧室|阳台|楼梯/.test(s.cs.where), `⬆ 上楼 climbs the stairs (${s.cs.where})`);
    ok(await p.evaluate(() => document.querySelector('[data-r="stairs"]').dataset.go === 'down' && /下楼/.test(document.querySelector('[data-r="stairs"]').textContent)), 'upstairs, the stairs button turns into ⬇ 下楼');
    const up2 = await p.evaluate(() => HomeGame.test.geo().band[1]);
    ok(s.cs.y >= up2[0] - .01 && s.cs.y <= up2[1] + .01, `…and stands on the upstairs floor (y ${s.cs.y.toFixed(1)} in ${up2.map(v => v.toFixed(1)).join('–')})`);
    await p.click('[data-go="down"]'); await idle(p);
    s = await st(p);
    ok(s.cs.f === 0 && s.cs.where !== '楼梯上', `⬇ 下楼 comes back down by the stairs, to under where you were (${s.cs.where})`);
    // a pot upstairs, on the balcony: going to it takes the stairs
    await p.evaluate(() => HomeGame.test.potAction(4)); await sleep(250);
    await p.click('.hm-seed[data-seed="daisy"]'); await idle(p);
    s = await st(p);
    ok(s.cs.f === 1 && s.cs.where === '阳台' && s.pots[4].seed === 'daisy', 'the balcony pot: up the stairs, and planted');
    await go(p, 'garden'); await idle(p); await settle(p);
    s = await st(p);
    // (upright the house is drawn bigger since the real look, 12-06: the view need not reach the garden's very edge, only keep you in it)
    const vis = await p.evaluate(() => innerWidth / (HomeGame.test.state().W / 100));
    ok(s.cs.f === 0 && s.cs.where === '花园' && s.camX < s.cs.x - 3 && s.cs.x < s.camX + vis - 3 && s.camX < 30 && !(await p.evaluate(() => !!document.querySelector('.hm-sheet'))), '🌱 花园 › 走去花园 walks all the way back (down the stairs), and the view with it');
    const caught = await p.waitForFunction(() => { const s = HomeGame.test.state(); return s.pet && Math.abs(s.pet.x - s.cs.x) < 9 && s.pet.f === 0; }, null, { timeout: 6000 }).then(() => true, () => false);
    ok(caught, `the pet followed, down the stairs and across (${JSON.stringify((await st(p)).pet)})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(5)) {
  console.log('\n5. Upgrades and festival pieces, from the one wallet');
  {
    const { p, ctx, errs } = await open(browser, { when: '2026-12-20T15:00:00', data: seed({ entries: POINTS(3000) }) });
    await enter(p);
    await sheet(p, 'house');
    ok(await p.evaluate(() => !!document.querySelector('[data-buy="hm_lv2"]') && !document.querySelector('[data-buy="hm_lv3"]')), 'Lv3 waits until Lv2 is built');
    const c0 = await p.evaluate(() => App._coinTest());
    await p.click('[data-buy="hm_lv2"]'); await p.waitForFunction(() => HomeGame.test.state().lv === 2, null, { timeout: 8000 }).catch(() => {});
    const c1 = await p.evaluate(() => App._coinTest());
    ok((await st(p)).lv === 2 && c1.balance === c0.balance - 600, `小平房 built for 600 (🪙 ${c0.balance} → ${c1.balance})`);
    ok(await p.evaluate(() => !document.querySelector('.hm-sheet')), 'the sheet closes so the new house can be seen');
    await sheet(p, 'house');
    ok(await p.evaluate(() => document.querySelector('[data-buy="hm_lv3"]').disabled), `两层小楼 (1500) can't be bought with 🪙 ${c1.balance}`);
    await sheet(p, 'shop');
    const shop = await p.evaluate(() => [...document.querySelectorAll('[data-buy]')].map(b => b.dataset.buy));
    ok(shop.includes('hm_xtree') && shop.includes('hm_lights') && !shop.includes('hm_lantern') && !shop.includes('hm_pumpkin'), `12-20: Christmas pieces on sale, not 春节's or 万圣节's (${shop.join(' ')})`);
    await p.click('[data-buy="hm_xtree"]'); await sleep(400);
    ok(await p.evaluate(() => !!document.querySelector('.hm-xtree')), 'the Christmas tree stands in the garden at once');
    ok(await p.evaluate(() => /每年圣诞摆出来/.test(document.querySelector('.hm-sheet-body').textContent)), 'and the shop says it comes back every year');
    const c2 = await p.evaluate(() => App._coinTest());
    ok(c2.balance === c1.balance - 120, `🪙 ${c1.balance} → ${c2.balance}`);
    // the same wallet the 小窝's shop reads
    const owned = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).decorOwned.map(r => r.itemId + ':' + r.ptsSpent));
    ok(owned.includes('hm_lv2:600') && owned.includes('hm_xtree:120'), `bought through the 小窝's own ledger (${owned.join(' ')})`);
    await p.evaluate(() => App.closeHome());
    // the tree goes back in its box after the festival, and comes out again next year
    await at(p, '2027-03-01T15:00:00'); await enter(p);
    ok(await p.evaluate(() => !document.querySelector('.hm-xtree')), 'in March the tree is put away');
    await sheet(p, 'shop'); await p.click('.hm-sheet [data-shop-tab="fest"]'); await sleep(120);   // (outside a festival the shop opens on 花园)
    ok(await p.evaluate(() => /收起来的节日装饰/.test(document.querySelector('.hm-sheet-body').textContent) && !document.querySelector('[data-buy="hm_xtree"]')), '…the shop lists it as stored, and doesn\'t sell it now');
    await p.evaluate(() => App.closeHome());
    await at(p, '2027-12-15T15:00:00'); await enter(p);
    ok(await p.evaluate(() => !!document.querySelector('.hm-xtree')), 'and the next December it is up again by itself');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(6)) {
  console.log('\n6. The festivals arrive by themselves');
  for (const [when, fest, sign, label] of [
    ['2026-12-20T15:00:00', 'xmas', '.hm-snowcap', '圣诞: snow on the roof'],
    ['2026-12-24T15:00:00', 'anniv', '.hm-banner', '周年 (12-24): the banner'],
    ['2027-02-08T15:00:00', 'cny', '.hm-fu', '春节: 福 on the door'],
    ['2027-02-14T15:00:00', 'vday', '.hm-fheart', '情人节: hearts in the air'],
    ['2026-10-28T21:00:00', 'halloween', '.hm-bat', '万圣节 night: bats'],
    ['2027-09-15T21:00:00', 'midautumn', '.hm-scene.hm-f-midautumn.hm-night', '中秋 night: the big moon'],
  ]) {
    const { p, ctx } = await open(browser, { when });
    await enter(p);
    const s = await st(p);
    const seen = await p.evaluate((sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none'; }, sign);
    ok(s.fest === fest && seen, `${label} (${s.fest})`);
    if (fest === 'anniv') ok(await p.evaluate(() => !!document.querySelector('.hm-snowcap')), '…and it is still 圣诞 in the garden that day');
    await ctx.close();
  }
  {
    const { p, ctx } = await open(browser, { when: '2026-11-25T21:30:00' });
    await enter(p);
    ok(await p.evaluate(() => document.querySelector('.hm-scene').classList.contains('hm-night') && !document.querySelector('.hm-snowcap')), 'an ordinary night: night sky, no festival');
    await at(p, '2026-11-26T18:00:00');
    ok(await p.evaluate(() => document.querySelector('.hm-scene').classList.contains('hm-dusk')), 'dusk the next day, without reopening');
    await ctx.close();
  }
  }

  if (want(7)) {
  console.log('\n7. A save whose answer is lost, and a network that is down');
  {
    const { p, ctx, errs } = await open(browser);
    await enter(p); await p.evaluate(() => App.closeHome()); await sleep(200);   // (loads home.js)
    // the first write reaches the "server" and its answer never comes back
    await p.evaluate(() => {
      const api = App._homeApiTest(), put = api.save.put;
      let drop = 1;
      api.save.put = async (d, r) => { const res = await put(d, r); if (drop-- > 0) throw new Error('network'); return res; };
      HomeGame.open(api);
    });
    await sleep(300);
    const rev0 = ((await saved(p)) || { rev: 0 }).rev;
    await p.evaluate(() => HomeGame.test.act({ t: 'plant', pot: 0, seed: 'daisy' })); await sleep(400);
    let s = await st(p);
    ok(s.pending === 1, 'the answer was lost: the planting is kept to send again');
    await p.evaluate(() => HomeGame.test.flush()); await idle(p);
    s = await st(p);
    const t = await toast(p);
    ok(s.pending === 0 && s.pots[0].seed === 'daisy' && !/已经种上了|刚在这个花盆|先把/.test(t), `the retry finds its own planting already saved: nothing doubled, nothing said about it (「${t}」)`);
    const sv = await saved(p);
    ok(sv.rev === rev0 + 1 && sv.data.pots[0].seed === 'daisy' && sv.data.pots.filter(Boolean).length === 1, `saved once (rev ${rev0} → ${sv.rev})`);
    await p.evaluate(() => App.closeHome()); await sleep(300);
    // now nothing gets through: the actions wait on the phone, even across closing the house
    await p.evaluate(() => {
      const api = App._homeApiTest();
      api.save.put = async () => { throw new Error('offline'); };
      api.save.get = async () => { throw new Error('offline'); };
      HomeGame.open(api);
    });
    await sleep(300);
    const id = (await st(p)).pots[0].id;
    await p.evaluate((id) => HomeGame.test.act({ t: 'water', pot: 0, id }), id); await sleep(400);
    s = await st(p);
    ok(s.pending === 1 && s.pots[0].stage === 1, 'offline: the watering shows at once and waits to be sent');
    await p.evaluate(() => App.closeHome()); await sleep(300);
    const kept = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('hm_pending_')).map(k => JSON.parse(localStorage.getItem(k)).length));
    ok(kept.reduce((a, b) => a + b, 0) >= 1, `closing the house keeps it on the phone (${kept})`);
    await enter(p); await idle(p); await sleep(300);
    s = await st(p);
    const sv2 = await saved(p);
    ok(s.pending === 0 && sv2.data.pots[0].w['2026-11-25'] === 1, 'back online, the next visit sends it');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(8)) {
  console.log('\n8. The 客厅 has its own furniture; 呆呆的小窝 is 呆呆\'s, and its door is in the garden (2026-11-30)');
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ entries: POINTS() }) });
    await enter(p);
    const look = await p.evaluate(() => ({ nest: document.querySelectorAll('.hm-bwall .hm-mp, .hm-props .hm-mpf, .hm-mwin').length,
      own: ['sofa2', 'ctable', 'tv'].map((k) => !!document.querySelector(`.hm-props .hm-thing[data-dz="hm_b_${k}"]`)) }));
    ok(look.nest === 0 && look.own.every(Boolean), `the 客厅 copies nothing of 呆呆的小窝 any more and has its own sofa, coffee table and TV (${look.own})`);
    const inside = await p.evaluate(() => { const st = HomeGame.test.state(), L = HomeGame.test.LVS[st.lv], r0 = L.rooms[0], b = document.querySelector('.hm-band').getBoundingClientRect(), X = (x) => b.left + (x - st.camX) * st.W / 100;
      return [...document.querySelectorAll('.hm-props .hm-thing')].filter((e) => /_(sofa2|ctable|tv)$/.test(e.dataset.dz || '')).every((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.left >= X(r0.x0) - 2 && r.right <= X(r0.x1) + 2; }); });
    ok(inside, 'its furniture stands inside the 客厅, at a size you can see');
    // 一起坐沙发: the 客厅's own sofa is the seat
    ok(await p.evaluate(() => !document.querySelector('[data-a="sit"]').hidden), 'the 客厅\'s sofa is a seat: there is 🛋️ 坐下');
    await p.click('[data-a="sit"]'); await idle(p); await sleep(250);
    const sat = await p.evaluate(() => {
      const el = document.querySelector('.hm-ch.hm-me'), ch = el.querySelector('svg').getBoundingClientRect();
      const so = [...document.querySelectorAll('.hm-props .hm-thing')].find(e => /_sofa2$/.test(e.dataset.dz || '')), sofa = so.getBoundingClientRect();
      const feet = ch.top + ch.height * (100 / 112);   // where the feet are in the drawing
      return { sit: el.classList.contains('hm-sit'), label: document.querySelector('[data-a="sit"]').textContent, feet, top: sofa.top, bottom: sofa.bottom, cx: ch.x + ch.width / 2, l: sofa.left, r: sofa.right, where: HomeGame.test.state().cs.where, front: +el.style.zIndex > +so.style.zIndex };
    });
    ok(sat.sit && /站起来/.test(sat.label) && sat.where === '客厅' && sat.front, `CS walked to the sofa and sat down, drawn in front of it (${sat.label})`);
    ok(sat.feet > sat.top + (sat.bottom - sat.top) * .3 && sat.feet < sat.bottom && sat.cx > sat.l && sat.cx < sat.r, `on the cushion — not floating above it or sunk into the floor (feet ${sat.feet.toFixed(0)}, sofa ${sat.top.toFixed(0)}–${sat.bottom.toFixed(0)})`);
    await p.screenshot({ path: `${SHOTS}/home_sit.png` });
    await go(p, 'garden'); await sleep(150);
    ok(await p.evaluate(() => !document.querySelector('.hm-ch.hm-me').classList.contains('hm-sit') && /坐下/.test(document.querySelector('[data-a="sit"]').textContent)), 'walking away stands up');
    await idle(p);
    await sheet(p, 'house');
    ok(/去呆呆的小窝/.test(await p.textContent('.hm-sheet [data-a="nest"]')) && !/布置客厅/.test(await p.textContent('.hm-sheet')), `🏠 房子 says where 呆呆's room is, and no longer sends you there to furnish the 客厅 (「${(await p.textContent('.hm-sheet [data-a="nest"]')).trim()}」)`);
    await p.click('[data-a="nest"]'); await sleep(900);
    ok(await p.evaluate(() => !document.querySelector('.hm-root') && document.getElementById('pet-page')?.classList.contains('open')), '…and its button opens 呆呆的小窝');
    const nest = await p.evaluate(() => ({ title: document.getElementById('pet-page-name').textContent, decor: [...document.querySelectorAll('.pet-decor-name')].map((e) => e.textContent), back: document.querySelector('.pet-panel .hm-open')?.textContent || '' }));
    ok(nest.title === '呆呆的小窝' && nest.decor.every((d) => d === '装扮呆呆的小窝'), `the room says whose it is: 「${nest.title}」, 「${nest.decor[0]}」`);
    ok(/回我们的家/.test(nest.back), `and has a door back to the house: 「${nest.back.trim()}」`);
    await p.click('.pet-panel .hm-open'); await p.waitForFunction(() => !!document.querySelector('.hm-root'), null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => !!document.querySelector('.hm-root') && !document.getElementById('pet-page')?.classList.contains('open')), '…which opens it again');
    // 呆呆's door: the garden's 宠物屋, with the room's name on it; a tap walks you there and in
    await idle(p); await p.waitForSelector('[data-door="nest"]', { timeout: 6000 }).catch(() => {});
    const door = await p.evaluate(() => { const d = document.querySelector('[data-door="nest"]'); return d ? { tag: d.querySelector('.hm-door-tag').textContent, z: +d.style.zIndex } : null; });
    ok(door && /呆呆的小窝/.test(door.tag) && door.z < 2000, `the garden's 宠物屋 says 「${door && door.tag}」, under the two of you`);
    await p.evaluate(() => HomeGame.test.walk(30, 0)); await idle(p); await settle(p);
    await p.click('[data-door="nest"]'); await p.waitForFunction(() => document.getElementById('pet-page')?.classList.contains('open'), null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => !document.querySelector('.hm-root') && document.getElementById('pet-page')?.classList.contains('open')), 'a tap on the 宠物屋 walks you there and into 呆呆的小窝');
    await p.click('.pet-panel .hm-open'); await p.waitForFunction(() => !!document.querySelector('.hm-root'), null, { timeout: 8000 }).catch(() => {});
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(9)) {
  console.log('\n9. Screens: 360–1280, both themes; reduced motion');
  // from a folded Galaxy Fold and a first-generation iPhone SE to a desktop, both ways up; the narrow and
  // the two-storey ones also with every action button showing (next to the partner, by the sofa)
  for (const [w, h, lv] of [[280, 653, 3], [320, 568, 3], [360, 740, 1], [390, 844, 1], [430, 932, 1], [667, 375, 3], [844, 390, 3], [820, 1180, 2], [1280, 800, 3], [1920, 1080, 1]]) for (const theme of ['light', 'dark']) {
    const { p, ctx, errs } = await open(browser, { w, h, theme, data: seed({ owned: lv === 3 ? ['hm_lv2', 'hm_lv3'] : lv === 2 ? ['hm_lv2'] : [] }), hinted: false });
    await enter(p);
    if (w < 400) { await p.evaluate(() => { const g = document.querySelector('[data-r="hug"]'); g.hidden = false; g.disabled = false; document.querySelector('[data-a="sit"]').hidden = false; }); await sleep(100); }
    const m = await p.evaluate(() => {
      const root = document.querySelector('.hm-root'), rr = root.getBoundingClientRect(), band = document.querySelector('.hm-band').getBoundingClientRect();
      const st = HomeGame.test.state(), vis = (e) => e && e.offsetParent && getComputedStyle(e).visibility !== 'hidden';
      const small = [...root.querySelectorAll('button')].filter(b => vis(b) && !b.closest('.hm-sheet') && b.getBoundingClientRect().height < 39.5 && !b.classList.contains('hm-edge')).map(b => b.textContent.trim().slice(0, 8) + ':' + b.getBoundingClientRect().height.toFixed(1));
      const clipped = [...root.querySelectorAll('.hm-mbtn, .hm-act span, .hm-coins, .hm-title b, .hm-hint li span')].filter(e => vis(e) && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim().slice(0, 8));
      const todo = document.querySelector('.hm-todo').getBoundingClientRect(), floor = band.top + (HomeGame.test.geo().floors[0].front + 3.4) / 100 * band.height;
      const ctl = [...document.querySelectorAll('.hm-ctl')].map(c => c.getBoundingClientRect());
      // a wide screen puts the house in the middle and the buttons beside it; otherwise they stand on the lawn under it
      const houseL = band.left + (0 - st.camX) * st.W / 100, houseR = houseL + HomeGame.test.LVS[st.lv].world * st.W / 100;
      const covers = ctl.some(c => c.top < floor - 1 && c.right > houseL && c.left < houseR);
      const bs = [...root.querySelectorAll('.hm-top > *, .hm-mbtn, .hm-todo, .hm-ctl > *')].filter(vis).map(e => ({ t: e.textContent.trim().slice(0, 4), r: e.getBoundingClientRect() }));
      const overlap = [];
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i].r, b = bs[j].r; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap.push(bs[i].t + '×' + bs[j].t); }
      const off = [...root.querySelectorAll('button, .hm-title, .hm-coins, .hm-todo')].filter(vis).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map(e => e.textContent.trim().slice(0, 4));
      const hint = document.querySelector('.hm-hint'), hr = hint && !hint.hidden ? hint.getBoundingClientRect() : null;
      return { full: Math.abs(rr.width - innerWidth) < 1 && Math.abs(rr.height - innerHeight) < 1, over: root.scrollWidth > root.clientWidth + 1, bw: band.width, bh: band.height,
        small, clipped, under: root.classList.contains('hm-short') ? band.top >= document.querySelector('.hm-menu').getBoundingClientRect().bottom - 1 && todo.top >= floor - 1 : band.top + (Math.min(...HomeGame.test.LVS[st.lv].rooms.map(r => r.top)) - 4) / 100 * band.height >= todo.bottom - 1, covers, hint: hr ? hr.left >= 0 && hr.right <= innerWidth && hr.top >= 0 && hr.bottom <= innerHeight : true,
        font: getComputedStyle(document.querySelector('.hm-mbtn')).fontSize, ch: document.querySelector('.hm-ch.hm-me').getBoundingClientRect().width, overlap, off };
    });
    ok(m.full && !m.over && Math.abs(m.bw / m.bh - 4 / 3) < .02 && !m.small.length && !m.clipped.length && m.under && !m.covers && m.hint && /^1[34]px$/.test(m.font) && m.ch >= 24 && !m.overlap.length && !m.off.length,
      `${w}×${h} Lv${lv} ${theme}: full screen, the house ${Math.round(m.bw)}×${Math.round(m.bh)} under the buttons at the top (${m.under}), the bottom buttons off the floor (${!m.covers}), no small buttons ${JSON.stringify(m.small)}, nothing cut off ${JSON.stringify(m.clipped)}, no buttons on each other ${JSON.stringify(m.overlap)}, none off screen ${JSON.stringify(m.off)}, the welcome inside, you ${Math.round(m.ch)}px wide`);
    if (w === 390 || w === 1280 || w === 844) await p.screenshot({ path: `${SHOTS}/home_${w}x${h}_${theme}.png` });
    if (errs.length) ok(false, `${w} ${theme} page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  {
    const { p, ctx, errs } = await open(browser, { reduced: true, data: seed({ owned: ['hm_lv2', 'hm_lv3'] }), when: '2026-12-20T21:00:00' });
    await enter(p);
    const moving = await p.evaluate(() => document.querySelector('.hm-root').getAnimations({ subtree: true }).filter(a => a.playState === 'running').length);
    ok(moving === 0, `reduced motion: nothing animates (${moving} running), snow and lights included`);
    await p.click('[data-go="up"]'); await sleep(250);
    const s = await st(p);
    ok(s.cs.f === 1 && !s.cs.path, 'walking is a step, not a glide');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(10)) {
  console.log('\n10. The full-screen house, used only by its buttons (a first visit, then a whole day)');
  {
    const { p, ctx, errs } = await open(browser, { hinted: false, data: seed({ entries: POINTS() }) });
    await enter(p);
    // the first visit: a welcome, not a wall of text
    ok(await p.evaluate(() => { const h = document.querySelector('.hm-hint'); return !!h && !h.hidden && h.querySelectorAll('li').length === 3; }), 'the first visit opens on a three-step welcome');
    const [cx, cy] = await p.evaluate(() => { const r = document.querySelector('.hm-hint').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 30]; });
    await p.mouse.click(cx, cy); await sleep(200);
    ok(!(await st(p)).cs.path && await p.evaluate(() => !document.querySelector('.hm-hint').hidden), 'a tap on the welcome card does not walk you anywhere behind it');
    await p.click('[data-a="hint-help"]'); await sleep(200);
    ok(await p.evaluate(() => document.querySelector('.hm-hint').hidden && /怎么玩/.test(document.querySelector('.hm-sheet-top').textContent) && document.querySelector('[data-sheet="help"]').getAttribute('aria-pressed') === 'true'), '「看玩法」 opens ❓ 怎么玩, and its button shows it is open');
    ok(await p.evaluate(() => ['走路', '种花', '一起', '房子', '节日'].every(t => document.querySelector('.hm-sheet-body').textContent.includes(t))), '…which covers walking, flowers, the two of you, the house and the festivals');
    await p.evaluate(() => App.closeHome()); await enter(p);
    ok(await p.evaluate(() => document.querySelector('.hm-hint').hidden), 'the welcome is shown once, not every visit');
    // every menu opens its sheet; each closes four ways
    const titles = { help: '怎么玩', garden: '花园', house: '房子', shop: '小店' };   // (the 节日小店 became the 小店 with 🎨 布置: festivals are its 节日 tab)
    for (const k of Object.keys(titles)) {
      await p.click(`[data-sheet="${k}"]`); await sleep(150);
      const t = await p.evaluate(() => document.querySelector('.hm-sheet-top')?.textContent || '');
      ok(t.includes(titles[k]), `the ${titles[k]} button opens 「${t.replace('✕', '').trim()}」`);
      const how = ['✕', 'the same button again', 'a tap outside it', 'Esc'][Object.keys(titles).indexOf(k)];
      if (how === '✕') await p.click('.hm-sheet [data-a="close-sheet"]');
      else if (how === 'the same button again') await p.evaluate((k) => document.querySelector(`[data-sheet="${k}"]`).click(), k);
      else if (how === 'a tap outside it') await p.mouse.click(10, 140);
      else await p.keyboard.press('Escape');
      await sleep(150);
      ok(await p.evaluate(() => !document.querySelector('.hm-sheet') && !!document.querySelector('.hm-root')), `…and closes with ${how}, leaving the house open`);
    }
    // a whole day in the garden, using only the blue "next thing" chip
    const chip = () => p.evaluate(() => document.querySelector('.hm-todo').textContent);
    ok(/还有空花盆/.test(await chip()), `an empty garden: 「${await chip()}」`);
    // it always suggests the most useful thing: a flower to pick, then a pot to water, then one to plant
    const said = [];
    for (let n = 0; n < 4; n++) {
      said.push((await chip()).replace(/ · 点这里.*/, ''));
      await p.click('.hm-todo', { force: true }); await sleep(150);
      if (await p.evaluate(() => !!document.querySelector('.hm-seed'))) await p.click('.hm-seed[data-seed="sunflower"]');
      await idle(p);
    }
    let s = await st(p);
    ok(JSON.stringify(said) === JSON.stringify(['🌱 还有空花盆', '💧 还有 1 盆花等你浇水', '🌱 还有空花盆', '💧 还有 1 盆花等你浇水']), `plant, water, plant, water — in the order it suggests: ${said.join(' → ')}`);
    ok(s.pots.every(q => q.seed === 'sunflower' && q.mine && q.stage === 1), 'four taps on the chip: two sunflowers planted and watered');
    ok(/都照顾好了/.test(await chip()) && await p.evaluate(() => document.querySelector('.hm-todo').classList.contains('hm-done')), `then it rests: 「${await chip()}」`);
    await p.click('.hm-todo', { force: true }); await sleep(150);
    ok(await p.evaluate(() => /花园/.test(document.querySelector('.hm-sheet-top').textContent)), '…and tapping it then shows the garden');
    await p.click('.hm-sheet [data-a="close-sheet"]');
    // the next days, still only the chip: water, bloom, pick
    for (const d of ['26', '27', '28', '29']) {
      await at(p, `2026-11-${d}T09:00:00`);
      for (let n = 0; n < 2; n++) { await p.click('.hm-todo', { force: true }); await idle(p); }
    }
    s = await st(p);
    ok(s.pots.every(q => q.bloom) && /花开了/.test(await chip()), `day five: both in flower, and the chip says so (「${await chip()}」)`);
    const c0 = await p.evaluate(() => App._coinTest());
    for (let n = 0; n < 2; n++) { await p.click('.hm-todo', { force: true }); await idle(p); }
    const c1 = await p.evaluate(() => App._coinTest());
    s = await st(p);
    ok(s.view.picked === 2 && s.pots.every(q => q.empty) && c1.balance === c0.balance + 20, `two more taps pick both: 2 flowers, 🪙 ${c0.balance} → ${c1.balance}`);
    ok(/还有空花盆/.test(await chip()), 'and the chip starts the next round');
    // the buttons at the bottom
    await p.click('[data-a="wave"]'); await sleep(150);
    ok(await p.evaluate(() => [...document.querySelectorAll('.hm-pop')].some(e => e.textContent === '👋')), '👋 招手 waves');
    ok(await p.evaluate(() => { const b = document.querySelector('[data-r="hug"]'); return b.disabled && b.hidden; }), '💞 互动 appears only when someone is next to you');
    ok(await p.evaluate(() => document.querySelector('[data-r="stairs"]').hidden), 'no stairs button in a one-storey house');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  }

  if (want(11)) {
  console.log('\n11. A laptop: the whole house from the keyboard');
  {
    const { p, ctx, errs } = await open(browser, { w: 1280, h: 800, touch: false, data: seed({ owned: ['hm_lv2', 'hm_lv3'], entries: POINTS() }) });
    await enter(p);
    const S = () => st(p);
    // ← → / A D walk for as long as they are held
    await p.evaluate(() => HomeGame.test.teleport(60, 0)); await sleep(150);
    let x0 = (await S()).cs.x;
    await p.keyboard.down('ArrowRight'); await sleep(700);
    const mid = (await S()).cs;
    await p.keyboard.up('ArrowRight'); await sleep(350);
    let x1 = (await S()).cs.x;
    ok(mid.hold && mid.hold[0] === 1 && x1 > x0 + 6, `holding → walks right while held (${x0.toFixed(1)} → ${x1.toFixed(1)})`);
    const after = (await S()).cs.x; await sleep(400);
    ok(Math.abs((await S()).cs.x - after) < .6, '…and stops when it is let go');
    await p.keyboard.down('a'); await sleep(600); await p.keyboard.up('a'); await sleep(350);
    ok((await S()).cs.x < x1 - 4, 'A walks left too');
    // the window losing focus mid-walk must not leave you walking
    await p.keyboard.down('d'); await sleep(250);
    await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await sleep(200);
    const b0 = (await S()).cs.x; await sleep(500);
    ok((await S()).cs.hold === 0 && Math.abs((await S()).cs.x - b0) < 1.2, 'leaving the window stops the walk (no key-up ever comes)');
    await p.keyboard.up('d');
    // ↑ / W walk into the room, ↓ / S out of it; two at once go diagonally
    await p.evaluate(() => HomeGame.test.teleport(66, 0, 90)); await sleep(150);
    let k0 = (await S()).cs;
    await p.keyboard.down('ArrowUp'); await sleep(500);
    const kup = (await S()).cs;
    await p.keyboard.down('ArrowRight'); await sleep(400);
    const kdiag = (await S()).cs;
    await p.keyboard.up('ArrowRight'); await p.keyboard.up('ArrowUp'); await sleep(300);
    ok(kup.hold && kup.hold[1] === -1 && kup.y < k0.y - 2 && kup.s < k0.s, `↑ walks into the room, getting smaller (y ${k0.y.toFixed(1)} → ${kup.y.toFixed(1)})`);
    ok(kdiag.hold && kdiag.hold[0] === 1 && kdiag.hold[1] === -1 && kdiag.x > kup.x + 2, '↑ and → together walk diagonally');
    await p.keyboard.down('s'); await sleep(400); await p.keyboard.up('s'); await sleep(300);
    ok((await S()).cs.y > kdiag.y + 1.5, 'S walks back out');
    // F takes the stairs, both ways
    await p.keyboard.press('f'); await idle(p);
    ok((await S()).cs.f === 1, 'F takes the stairs up');
    await p.keyboard.press('f'); await idle(p);
    ok((await S()).cs.f === 0, '…and F again comes back down');
    // Space does the 「下一步」 chip; E uses the pot you stand by
    const chip = await p.evaluate(() => { const t = document.querySelector('.hm-todo'); return t && !t.hidden ? t.textContent : ''; });
    await p.keyboard.press(' '); await sleep(300);
    const spaced = await p.evaluate(() => !!document.querySelector('.hm-sheet .hm-seed') || HomeGame.test.state().cs.path > 0);
    ok(chip && spaced, `空格 does what the chip says (「${chip}」)`);
    await p.evaluate(() => document.querySelector('.hm-sheet [data-a="close-sheet"]')?.click()); await sleep(200);
    const px = await p.evaluate(() => HomeGame.test.LVS[HomeGame.test.state().lv].pots[0][0]);
    await p.evaluate((x) => HomeGame.test.teleport(x + 2, 0), px); await sleep(150);
    await p.keyboard.press('e'); await sleep(400);
    ok(await p.evaluate(() => !!document.querySelector('.hm-sheet .hm-seed')), 'E by an empty pot asks which seed');
    await p.keyboard.press('Escape'); await sleep(250);
    ok(await p.evaluate(() => !document.querySelector('.hm-sheet') && !!document.querySelector('.hm-root')), 'Esc closes the sheet, not the house');
    await p.evaluate(() => HomeGame.test.teleport(80, 0)); await sleep(150);   // inside, away from every pot
    await p.keyboard.press('e'); await sleep(300);
    ok(/走到花盆旁边/.test(await toast(p)), `E away from the pots says where to go: 「${await toast(p)}」`);
    // H hugs (or says why not), J waves, K sits on the 客厅's sofa
    await p.keyboard.press('h'); await sleep(250);
    ok(/抱抱|不在家/.test(await toast(p)), `H: 抱抱, or why not: 「${await toast(p)}」`);
    await p.keyboard.press('j'); await sleep(250);
    ok(await p.evaluate(() => [...document.querySelectorAll('.hm-pop')].some(e => e.textContent === '👋')), 'J waves');
    const sofa = await p.evaluate(() => !document.querySelector('[data-r="sit"]').hidden);
    await p.keyboard.press('k'); await idle(p); await sleep(400);
    if (sofa) {
      ok(/站起来/.test(await p.textContent('[data-r="sit"]')), 'K walks to the sofa and sits (the button now says 站起来)');
      await p.keyboard.press('k'); await sleep(300);
      ok(/坐下/.test(await p.textContent('[data-r="sit"]')), '…and K again stands up');
    } else ok(/沙发/.test(await toast(p)), `no sofa in the 客厅: K says so (「${await toast(p)}」)`);
    // 1–4 open the menus, the same key closes; the browser's own shortcuts are left alone
    await p.keyboard.press('2'); await sleep(250);
    ok(await p.evaluate(() => document.querySelector('[data-sheet="garden"]').getAttribute('aria-pressed') === 'true'), '2 opens 🌱 花园');
    await p.keyboard.press('2'); await sleep(250);
    ok(await p.evaluate(() => !document.querySelector('.hm-sheet')), '…and 2 again closes it');
    await p.keyboard.press('1'); await sleep(250);
    ok(await p.evaluate(() => { const k = document.querySelector('.hm-sheet .hm-keys'); return !!k && getComputedStyle(k).display !== 'none'; }), '❓ 玩法 lists the keys on a laptop');
    await p.keyboard.press('Escape'); await sleep(200);
    x0 = (await S()).cs.x;
    await p.keyboard.down('Meta'); await p.keyboard.down('ArrowRight'); await sleep(400); await p.keyboard.up('ArrowRight'); await p.keyboard.up('Meta'); await sleep(200);
    ok(Math.abs((await S()).cs.x - x0) < .6, '⌘ → is the browser\'s, not a walk');
    // each button shows its key on a laptop
    const keys = await p.evaluate(() => [...document.querySelectorAll('.hm-root [data-key]')].filter(b => b.offsetParent).map(b => b.dataset.key + ':' + getComputedStyle(b, '::after').content.replace(/"/g, '')));
    ok(keys.length >= 7 && keys.every(k => k.split(':')[0] === k.split(':')[1]), `the keys are drawn on the buttons: ${keys.join(' ')}`);
    await p.screenshot({ path: `${SHOTS}/hm_keyboard_1280.png` });
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  {
    // a phone never shows the keys
    const { p, ctx } = await open(browser, { mobile: !WEBKIT });
    await enter(p);
    ok(await p.evaluate(() => [...document.querySelectorAll('.hm-root [data-key]')].every(b => getComputedStyle(b, '::after').content === 'none')), 'a touch screen shows no key labels');
    await ctx.close();
  }
  }

  if (want(12)) {
  console.log('\n12. The two of you: 💞 互动, hand in hand, round the furniture — and a house that lives');
  {
    const { p, ctx, errs } = await open(browser, { w: 390, h: 844 });
    await enter(p);
    const S = () => st(p), C = () => p.evaluate(() => HomeGame.test.classes());
    const btn = () => p.evaluate(() => { const b = document.querySelector('[data-r="hug"]'); return !b.hidden && !b.disabled; });
    const Y = 88.5;   // in front of the garden's pots, clear of everything
    ok(!(await btn()), 'nobody home: no 💞 互动');
    await p.evaluate(() => HomeGame.test.interact('hug')); await sleep(150);
    ok(/不在家/.test(await toast(p)), `…and asking anyway says why: 「${await toast(p)}」`);
    await p.evaluate((y) => { HomeGame.test.teleport(10, 0, y); HomeGame.test.fakePeer(30, y); }, Y); await sleep(250);
    ok(!(await btn()), 'YY home but across the garden: still no 💞');
    await p.evaluate(() => HomeGame.test.interact('kiss')); await sleep(150);
    ok(/走到 YY 身边/.test(await toast(p)), `…asking says to go to her first: 「${await toast(p)}」`);
    await p.evaluate((y) => HomeGame.test.teleport(24, 0, y), Y); await sleep(300);
    ok(await btn(), 'next to her: 💞 互动 is there');
    // the menu: four things, big enough for a thumb, closed again by its own button
    await p.click('[data-r="hug"]'); await sleep(200);
    const menu = await p.evaluate(() => { const m = document.querySelector('.hm-acts'); return { open: !m.hidden, n: m.querySelectorAll('.hm-actb:not([hidden])').length, words: [...m.querySelectorAll('.hm-actb:not([hidden]) span')].map(e => e.textContent).join(' '), small: [...m.querySelectorAll('.hm-actb:not([hidden])')].filter(b => b.getBoundingClientRect().height < 40).length, exp: document.querySelector('[data-r="hug"]').getAttribute('aria-expanded') }; });
    ok(menu.open && menu.n === 4 && menu.words === '抱抱 亲亲 击掌 牵手' && !menu.small && menu.exp === 'true', `💞 opens 「${menu.words}」, each ≥ 40px tall (跳舞 only while a song plays, §15)`);
    await p.click('[data-r="hug"]'); await sleep(150);
    ok(await p.evaluate(() => document.querySelector('.hm-acts').hidden), '…and its own button closes it again');
    // 抱抱: CS walks up to her, they face each other and lean in, hearts
    await p.click('[data-r="hug"]'); await sleep(150);
    await p.click('.hm-actb[data-act="hug"]');
    const hugged = await p.waitForFunction(() => document.querySelectorAll('.hm-ch.hm-hug').length === 2, null, { timeout: 5000 }).then(() => true, () => false);
    let s = await S(), c = await C();
    ok(hugged && Math.abs(s.yy.x - s.cs.x - 3.2) < .5 && Math.abs(s.cs.y - s.yy.y) < .3, `抱抱: CS walks up to YY first and they hug (${(s.yy.x - s.cs.x).toFixed(1)} apart)`);
    ok(!/hm-flip/.test(c.cs) && /hm-flip/.test(c.yy) && /hm-happy/.test(c.cs) && /hm-happy/.test(c.yy), 'they turn to face each other, with happy eyes');
    ok(await p.evaluate(() => [...document.querySelectorAll('.hm-say')].some(e => e.textContent === '抱抱～') && document.querySelectorAll('.hm-heart').length > 0), '「抱抱～」 over CS, and hearts');
    await sleep(1900);
    ok(!/hm-hug/.test((await C()).cs), '…and it ends by itself');
    // 亲亲: she blushes
    await p.click('[data-r="hug"]'); await sleep(150); await p.click('.hm-actb[data-act="kiss"]');
    const kissed = await p.waitForFunction(() => document.querySelectorAll('.hm-ch.hm-kiss').length === 2, null, { timeout: 4000 }).then(() => true, () => false);
    c = await C(); s = await S();
    ok(kissed && /hm-blush/.test(c.yy) && !/hm-blush/.test(c.cs) && Math.abs(s.yy.x - s.cs.x - 2.8) < .5, `亲亲: closer still (${(s.yy.x - s.cs.x).toFixed(1)}), and YY blushes`);
    await sleep(1700);
    // 击掌: an arm's length, and a 啪
    await p.click('[data-r="hug"]'); await sleep(150); await p.click('.hm-actb[data-act="five"]');
    const fived = await p.waitForFunction(() => document.querySelectorAll('.hm-ch.hm-five').length === 2, null, { timeout: 4000 }).then(() => true, () => false);
    await sleep(350); s = await S();
    ok(fived && Math.abs(s.yy.x - s.cs.x - 4.4) < .5 && await p.evaluate(() => [...document.querySelectorAll('.hm-say')].some(e => e.textContent === '啪！')), `击掌: an arm's length apart (${(s.yy.x - s.cs.x).toFixed(1)}), and YY says 啪！`);
    await sleep(900);
    // 牵手: whoever walks leads, the other walks beside them
    await p.click('[data-r="hug"]'); await sleep(150); await p.click('.hm-actb[data-act="hand"]');
    const held = await p.waitForFunction(() => !!HomeGame.test.hand(), null, { timeout: 4000 }).then(() => true, () => false);
    c = await C();
    ok(held && /hm-holding/.test(c.cs) && /hm-holding/.test(c.yy), '牵手: they hold hands');
    ok(await p.evaluate(() => /放手/.test(document.querySelector('.hm-actb[data-act="hand"]').textContent)), '…and 牵手 in the menu now says 放手');
    await p.evaluate((y) => HomeGame.test.walk(12, 0, y + 1.5), Y);
    await p.waitForFunction(() => { const s = HomeGame.test.state(); return !s.cs.path && !s.yy.path; }, null, { timeout: 8000 }).catch(() => {});
    await sleep(400); s = await S();
    ok(Math.abs(s.yy.x - (s.cs.x + 3.6)) < .8 && Math.abs(s.yy.y - s.cs.y) < .6 && !!(await p.evaluate(() => HomeGame.test.hand())), `CS walks off: YY comes along at CS's side, still holding hands (CS ${s.cs.x.toFixed(1)},${s.cs.y.toFixed(1)} · YY ${s.yy.x.toFixed(1)},${s.yy.y.toFixed(1)})`);
    await p.evaluate((y) => HomeGame.test.peerWalk(30, 0, y), Y);
    await sleep(300);
    await p.waitForFunction(() => { const s = HomeGame.test.state(); return !s.cs.path && !s.yy.path; }, null, { timeout: 8000 }).catch(() => {});
    await sleep(400); s = await S();
    ok(Math.abs(s.cs.x - (s.yy.x - 3.6)) < .8 && Math.abs(s.yy.x - 30) < .6, `YY leads the other way: CS goes with her, on her left (CS ${s.cs.x.toFixed(1)} · YY ${s.yy.x.toFixed(1)})`);
    await p.keyboard.press('l'); await sleep(200);
    c = await C();
    ok(!(await p.evaluate(() => HomeGame.test.hand())) && !/hm-holding/.test(c.cs + c.yy), 'L (or 放手) lets go');
    // name tags of two people side by side don't sit on each other
    c = await C();
    ok(/hm-tagup/.test(s.yy.x > s.cs.x ? c.yy : c.cs) && !/hm-tagup/.test(s.yy.x > s.cs.x ? c.cs : c.yy), 'side by side, the right-hand name tag moves up out of the way');
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  {
    // the two-storey house on a laptop: furniture to walk round, the stairs part held hands, the house's own life
    const { p, ctx, errs } = await open(browser, { w: 1280, h: 800, touch: false, when: '2026-11-25T15:00:00', data: seed({ owned: ['hm_lv2', 'hm_lv3'] }) });
    await enter(p);
    const S = () => st(p);
    const obst = await p.evaluate(() => HomeGame.test.obst());
    const kinds = [...new Set(obst.map(o => o.kind || o.what))];
    ok(['sofa2', 'ctable', 'tv', 'bed', 'table', 'stove', 'fridge', 'shelf', 'bench', 'pot', 'pethouse'].every(k => kinds.includes(k)), `everything standing on a floor is something to walk round, the 客厅's own sofa / coffee table / TV and 呆呆's 宠物屋 included: ${kinds.join(' ')}`);
    const sofa = obst.find(o => o.kind === 'sofa2' && !o.behind), g = await p.evaluate(() => HomeGame.test.geo());
    const cx = (sofa.x0 + sofa.x1) / 2, sofaX1 = Math.max(...obst.filter(o => o.kind === 'sofa2').map(o => o.x1));   // (the floor behind it is as wide as a person is drawn)
    ok(!(await p.evaluate(([f, x0, y0, x1, y1]) => HomeGame.test.clearLine(f, x0, y0, x1, y1), [0, cx, sofa.y1 + .6, cx, g.band[0][0] + .3])) && await p.evaluate(([f, x, y0, y1]) => HomeGame.test.clearLine(f, x, y0, x, y1), [0, sofaX1 + .8, sofa.y1 + .6, g.band[0][0] + .3]), 'there is no straight line through the sofa, and there is one beside it');
    // behind the sofa is not a place any more: you are drawn in front of everything, so standing there was standing in it
    ok(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [cx, g.band[0][0] + .3]), 'nobody can stand right behind the sofa');
    await p.evaluate(() => HomeGame.test.teleport(70, 0, 90.5)); await sleep(150);
    await p.evaluate(([x, y]) => HomeGame.test.walk(x, 0, y), [cx, g.band[0][0] + .3]);
    let inside = 0;
    for (let k = 0; k < 60; k++) { await sleep(70); const c = (await S()).cs; if (await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [c.x, c.y])) inside++; if (!c.path && k > 4) break; }
    let cs = (await S()).cs;
    ok(!inside && !(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [cs.x, cs.y])), `a tap behind the sofa walks you up to it, not round to behind it and never through it (${cs.x.toFixed(1)}, ${cs.y.toFixed(1)}, ${inside} frames inside)`);
    await p.keyboard.down('ArrowUp'); await sleep(900); await p.keyboard.up('ArrowUp'); await sleep(250);
    cs = (await S()).cs;
    ok(!(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [cs.x, cs.y])), `↑ into the room from there stops at the furniture (y ${cs.y.toFixed(1)})`);
    await p.keyboard.press('k'); await idle(p); await sleep(600);
    ok((await S()).cs.sit >= 0, 'and sitting on it still works: K walks round and sits down');
    await p.keyboard.press('k'); await sleep(200);
    const t0 = await p.evaluate(() => { const t = performance.now(); for (let k = 0; k < 20; k++) HomeGame.test.route(130, 84, 0); return (performance.now() - t) / 20; });
    ok(t0 < 8, `finding a way across the whole house takes ${t0.toFixed(2)} ms`);
    // hand in hand up to the stairs: they let go there
    await p.evaluate(() => { HomeGame.test.teleport(60, 0, 90); HomeGame.test.fakePeer(63.6, 90); }); await sleep(250);
    await p.evaluate(() => HomeGame.test.interact('hand'));
    await p.waitForFunction(() => !!HomeGame.test.hand(), null, { timeout: 4000 }).catch(() => {});
    await p.evaluate(() => HomeGame.test.walk(70, 1)); await sleep(2500);
    ok(!(await p.evaluate(() => HomeGame.test.hand())), 'holding hands, CS takes the stairs: they let go there');
    await idle(p);
    // the house's own life: birds by day, a clock that keeps the phone's time
    let life = await p.evaluate(() => ({ birds: document.querySelectorAll('.hm-bird').length, flies: document.querySelectorAll('.hm-fly').length, clocks: [...document.querySelectorAll('.hm-clock')].map(c => [...c.children].map(h => Math.round(parseFloat(h.style.transform.slice(7)))).join(' ')), tree: getComputedStyle(document.querySelector('.hm-tree svg')).animationName, svg: document.querySelectorAll('.hm-svg *').length }));
    ok(life.birds === 3 && !life.flies, `by day: birds cross the sky, no fireflies (${life.birds} / ${life.flies})`);
    ok(life.clocks.length === 1 && life.clocks[0] === '90 0', `a clock on the upstairs wall says 3 o'clock (hands at ${life.clocks[0]}°)`);
    ok(life.tree === 'hm-breeze', 'the garden tree moves in the breeze');
    // (260 until the real look, 2026-12-06: walls with dado and skirting, lit boards, the pond's stones — ~400. What
    // keeps the house fast is smooth-test's 「我们的家 opens」; this only catches the drawing growing again unnoticed)
    ok(life.svg < 420, `the whole house is still one light drawing (${life.svg} elements)`);
    await at(p, '2026-11-25T15:40:00');
    life = await p.evaluate(() => [...document.querySelectorAll('.hm-clock')].map(c => [...c.children].map(h => Math.round(parseFloat(h.style.transform.slice(7)))).join(' ')));
    ok(life[0] === '110 240', `forty minutes later it says 3:40 (hands at ${life[0]}°)`);
    await at(p, '2026-11-25T21:30:00');
    life = await p.evaluate(() => ({ night: document.documentElement.dataset.period, birds: document.querySelectorAll('.hm-bird').length, flies: document.querySelectorAll('.hm-fly').length }));
    ok(life.night === 'night' && !life.birds && life.flies === 8, `at night: fireflies in the garden, no birds (${life.flies} / ${life.birds})`);
    await at(p, '2027-04-20T10:00:00');
    life = await p.evaluate(() => ({ bf: document.querySelectorAll('.hm-bfly').length, season: HomeGame.test.state().season }));
    ok(life.season === 'spring' && life.bf === 2, `a spring morning: butterflies by the flowers (${life.bf})`);
    await p.screenshot({ path: `${SHOTS}/hm_life_1280.png` });
    ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  {
    // the small houses: a clock in 小平房's bedroom, none in 小木屋; reduced motion keeps the sky and the garden still
    const { p, ctx } = await open(browser, { w: 820, h: 1180, data: seed({ owned: ['hm_lv2'] }), reduced: true });
    await enter(p);
    const life = await p.evaluate(() => ({ clocks: document.querySelectorAll('.hm-clock').length, moving: document.querySelectorAll('.hm-bird, .hm-fly, .hm-bfly').length, tree: getComputedStyle(document.querySelector('.hm-tree svg')).animationName }));
    ok(life.clocks === 1 && !life.moving && life.tree === 'none', `小平房 has its clock; reduced motion: no birds, fireflies or butterflies, the tree still (${JSON.stringify(life)})`);
    await ctx.close();
  }
  }


  if (want(13)) {
  // 2026-11-29: 「can help add more decoration for the garden and house so can design itself」, 「can add all」 — 35 pieces
  // in the 🎁 小店 (花园 / 屋里 / 墙上 tabs beside 节日), and 🎨 布置 to put them anywhere: the garden, the lawn in front of
  // the house, any room's floor, a room's wall; dragged, flipped, put away, saved for both phones
  console.log('\n13. 🎨 布置: the pieces, the shop, putting them anywhere');
  const PIECES = ['hm_lv2', 'hm_lv3', 'hm_lamp', 'hm_d_piano', 'hm_d_swing', 'hm_d_ruground', 'hm_d_fairy', 'hm_d_mushlamp', 'hm_d_bush', 'hm_d_bush_2', 'hm_d_fountain', 'hm_d_sakura', 'hm_d_wardrobe'];
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: ['hm_lv2', 'hm_lv3', 'hm_lamp'], entries: POINTS(3000) }) });
    await enter(p);
    // the catalog
    const cat = await p.evaluate(() => { const T = HomeGame.test, D = T.DECO, ks = Object.keys(D);
      const cls = [...new Set(ks.flatMap((k) => (D[k].art.match(/class="([^"]+)"/g) || []).map((c) => c.slice(7, -1))))];
      return { n: ks.length, by: ['garden', 'room', 'wall'].map((c) => ks.filter((k) => D[k].cat === c).length), bad: ks.filter((k) => !D[k].art || !(D[k].price > 0) || !D[k].w || !D[k].max || !D[k].e), cls,
        copies: [T.dzDef('hm_d_bush_3') && T.dzDef('hm_d_bush_3').n, T.dzDef('hm_d_bush_4'), T.dzDef('hm_d_piano_2'), T.dzDef('hm_x'), T.dzDef('hm_rabbit~2') && T.dzDef('hm_rabbit~2').n] }; });
    ok(cat.n === 37 && cat.by.join() === '14,15,8' && !cat.bad.length, `37 pieces (the 35 and the 小音箱 / 小电脑): ${cat.by.join(' / ')} for the garden, the rooms and the walls, each with a drawing, a price and a size${cat.bad.length ? ' — missing: ' + cat.bad : ''}`);
    ok(cat.cls.every((c) => /^hm-dz-|^hm-av-|^hm-bulbglass$/.test(c)), `their drawings' classes are their own (${cat.cls.join(' ')}) — the pinwheel's first one was the pet's .hm-pin`);
    ok(cat.copies[0] === '圆圆灌木 3' && cat.copies[1] === null && cat.copies[2] === null && cat.copies[3] === null && cat.copies[4] === '小月亮路灯', `copies have their own ids, up to each piece's limit; the garden's 中秋 piece is a 月亮小路灯 now (${JSON.stringify(cat.copies)})`);
    // the shop
    await sheet(p, 'shop');
    const shop = await p.evaluate(() => ({ title: document.querySelector('.hm-sheet-top b').textContent, tabs: [...document.querySelectorAll('.hm-sheet [data-shop-tab]')].map((x) => x.textContent), on: document.querySelector('.hm-sheet .hm-dz-tab.on').dataset.shopTab, cards: document.querySelectorAll('.hm-sheet .hm-dz-it').length, art: document.querySelectorAll('.hm-sheet .hm-dz-it svg').length }));
    ok(shop.title.includes('小店') && shop.tabs.join('|') === '花园 14|节日' && shop.on === 'garden' && shop.cards === 14 && shop.art === 14, `🎁 小店 sells what goes outside — 花园 / 节日 — and opens on 花园 on an ordinary day, every piece drawn (${shop.tabs.join(' ')}; ${shop.cards} cards)`);
    // 🏠 房子 sells the house and what goes in it, in the same tabs and cards (2026-11-30: 「house item should buy at house」)
    await sheet(p, 'house');
    const hs = await p.evaluate(() => ({ tabs: [...document.querySelectorAll('.hm-sheet [data-house-tab]')].map((x) => x.textContent), on: document.querySelector('.hm-sheet .hm-dz-tab.on').dataset.houseTab, lvs: document.querySelectorAll('.hm-sheet .hm-lvc').length, arr: !!document.querySelector('.hm-sheet [data-a="arr"]') }));
    await p.click('.hm-sheet [data-house-tab="room"]'); await sleep(150);
    const hr = await p.evaluate(() => ({ cards: document.querySelectorAll('.hm-sheet .hm-dz-it').length, piano: !!document.querySelector('.hm-sheet [data-buy="hm_d_piano"]'), bush: !!document.querySelector('.hm-sheet [data-buy="hm_d_bush"]'), how: document.querySelector('.hm-sheet .hm-how').textContent }));
    await p.click('.hm-sheet [data-house-tab="wall"]'); await sleep(150);
    const hw = await p.evaluate(() => document.querySelectorAll('.hm-sheet .hm-dz-it').length);
    ok(hs.tabs.join('|') === '房子|屋里 13|墙上 8' && hs.on === 'lv' && hs.lvs === 3 && hs.arr, `🏠 房子 has 房子 / 屋里 / 墙上, opening on the house itself (${hs.tabs.join(' ')})`);
    ok(hr.cards === 13 && hr.piano && !hr.bush && hw === 8 && /🎁 小店/.test(hr.how), `屋里 sells the 13 room pieces (鱼缸 and 猫爬架 are 呆呆的小窝's) and 墙上 the 8 wall pieces — no garden piece, and it says where those are (${hr.cards} / ${hw})`);
    const shopHasRoom = await p.evaluate(async () => { document.querySelector('[data-sheet="shop"]').click(); await new Promise((r) => setTimeout(r, 150)); return !!document.querySelector('.hm-sheet [data-buy="hm_d_piano"], .hm-sheet [data-buy="hm_d_picture"]'); });
    ok(!shopHasRoom, 'and the 小店 sells no room or wall piece');
    const c0 = await p.evaluate(() => App.coinsTest ? App.coinsTest() : null);
    for (const id of ['hm_d_swing', 'hm_d_flowerbed']) { await p.click(`.hm-sheet [data-buy="${id}"]`); await sleep(350); }
    const second = await p.evaluate(() => { const b = document.querySelector('.hm-sheet [data-buy="hm_d_flowerbed_2"]'); return b ? b.textContent : null; });
    await p.click('.hm-sheet [data-buy="hm_d_flowerbed_2"]'); await sleep(350);
    const led = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).decorOwned.filter((r) => /^hm_d_/.test(r.itemId)).map((r) => r.itemId + ':' + r.ptsSpent));
    ok(led.join(' ') === 'hm_d_swing:120 hm_d_flowerbed:60 hm_d_flowerbed_2:60' && /再买一个/.test(second || ''), `bought through the 小窝's own ledger, a second 花坛 as 「再买一个」 (${led.join(' ')})`);
    // 去摆: 布置 opens with it put out where you are looking, on a lawn
    await p.click('.hm-sheet [data-dz-go="hm_d_swing"]'); await sleep(600);
    const a = await p.evaluate(() => { const T = HomeGame.test, q = T.dz().find((x) => x.id === 'hm_d_swing'), c = q && T.dzClamp('hm_d_swing', q.x, q.y);
      const tray = document.querySelector('.hm-dz-tray').getBoundingClientRect(), band = document.querySelector('.hm-band').getBoundingClientRect();
      return { arr: T.arr(), q, inR: !!c && Math.abs(c[0] - q.x) < .06 && Math.abs(c[1] - q.y) < .06 && (q.y > T.geo().floors[0].front || q.x < 40), walk: getComputedStyle(document.querySelector('.hm-ctl')).display, menu: getComputedStyle(document.querySelector('.hm-menu')).display, above: band.bottom <= tray.top + 1 }; });
    ok(a.arr && a.arr.sel === 'hm_d_swing' && a.q && a.q.placed && a.inR, `「去摆」 opens 🎨 布置 with the swing out and picked, on a lawn (${a.q && a.q.x}, ${a.q && a.q.y})`);
    ok(a.walk === 'none' && a.menu === 'none' && a.above, `while arranging the walking buttons and menus give way to the tray, and the whole house stands above it (${a.walk}, ${a.menu}, above: ${a.above})`);
    // a real drag: it follows the pointer and stays where garden pieces may stand
    const box = await p.evaluate(() => { const e = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"]').getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height * .6]; });
    await p.mouse.move(box[0], box[1]); await p.mouse.down(); for (let k = 1; k <= 10; k++) { await p.mouse.move(box[0] - k * 9, box[1] - k * 3); await sleep(16); } await p.mouse.up(); await sleep(500);
    const moved = await p.evaluate(() => HomeGame.test.dz().find((x) => x.id === 'hm_d_swing'));
    ok(moved.x < a.q.x - 2, `dragged with a real pointer, it follows (${a.q.x} → ${moved.x}, ${moved.y})`);
    await p.click('.hm-dz-tool [data-a="arr-flip"]'); await sleep(300);
    const fl = await p.evaluate(() => ({ q: HomeGame.test.dz().find((x) => x.id === 'hm_d_swing'), dom: !!document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-fl') }));
    ok(fl.q.fl && fl.dom, '↔ 翻转 turns it round');
    // the rules of where things go: a room piece can't go on the lawn, a wall piece hangs under the ceiling
    const rules = await p.evaluate(() => { const T = HomeGame.test, g = T.geo();
      const lawnR = T.dzClamp('hm_d_piano', 20, 95), lawnG = T.dzClamp('hm_d_bush', 20, 95), deepG = T.dzClamp('hm_d_bush', 70, 85), wall = T.dzClamp('hm_d_fairy', 66, 20);
      return { lawnR, lawnG, deepG, wall, F0: g.floors[0], F1: g.floors[1] }; });
    ok(rules.lawnR[0] >= 40 && rules.lawnR[1] <= rules.F0.front, `a room piece dragged onto the lawn stays in a room (${rules.lawnR.map((v) => v.toFixed(1))})`);
    ok(rules.lawnG[0] === 20 && rules.lawnG[1] === 95 && rules.deepG[1] > rules.F0.front, `a garden piece goes on the lawn, and inside the house it is pushed out onto the lawn in front (${rules.deepG.map((v) => v.toFixed(1))})`);
    ok(rules.wall[1] > 24 && rules.wall[1] < rules.F1.back, `a wall piece hangs on a wall, under the ceiling (${rules.wall.map((v) => v.toFixed(1))})`);
    // 收起 and 完成; the save keeps it, and the house shows it there next time
    await p.click('.hm-dz-tray [data-dz-card="hm_d_flowerbed"]'); await sleep(400);
    await p.click('.hm-dz-tool [data-a="arr-stow"]'); await sleep(400);
    const st = await p.evaluate(() => ({ dz: HomeGame.test.dz().map((x) => x.id), card: document.querySelector('.hm-dz-tray [data-dz-card="hm_d_flowerbed"] small').textContent }));
    ok(!st.dz.includes('hm_d_flowerbed') && /收起/.test(st.card), `↶ 收起 puts it back in the tray (「${st.card}」)`);
    await p.click('[data-a="arr-done"]'); await sleep(500);
    const done = await p.evaluate(() => ({ arr: HomeGame.test.arr(), walk: getComputedStyle(document.querySelector('.hm-ctl')).display }));
    ok(!done.arr && done.walk !== 'none', '完成 brings the walking buttons back');
    const sv = await saved(p);
    ok(sv && sv.data && sv.data.deco && sv.data.deco.hm_d_swing && sv.data.deco.hm_d_swing[2] === 1 && !sv.data.deco.hm_d_flowerbed, `the house save holds where it stands and that it's turned (${JSON.stringify(sv && sv.data && sv.data.deco)})`);
    await p.evaluate(() => App.closeHome()); await enter(p);
    const back = await p.evaluate(() => ({ q: HomeGame.test.dz().find((x) => x.id === 'hm_d_swing'), dom: !!document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-fl') }));
    ok(back.q && Math.abs(back.q.x - moved.x) < .11 && back.dom, 'opened again, it is where you left it, still turned');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // standing on the floors: walked round, under you, on the walls; the lamp you already had; at night; the keyboard
  {
    const deco = { hm_d_piano: [66, 80.6, 0], hm_d_wardrobe: [80, 90.6, 0], hm_d_ruground: [60, 86, 0], hm_d_fairy: [66, 70, 0], hm_d_mushlamp: [30, 96, 0], hm_d_fountain: [12, 95, 0] };
    const { p, ctx, errs } = await open(browser, { when: '2026-11-25T21:10:00', data: seed({ owned: PIECES, save: { data: { v: 1, pots: [], picked: 0, album: {}, log: [], pos: {}, deco }, rev: 1 } }) });
    await enter(p);
    const r = await p.evaluate(() => { const T = HomeGame.test, g = T.geo(), el = (id) => document.querySelector(`.hm-dz-item[data-dz="${id}"]`), z = (id) => +el(id).style.zIndex, me = document.querySelector('.hm-ch');
      return { all: T.dz().filter((q) => q.placed).length, behind: T.blocked(66, 80.1, 0), front: T.blocked(80, 90.4, 0), passY: g.passY[0], rug: z('hm_d_ruground'), wall: z('hm_d_fairy'), piano: z('hm_d_piano'), actor: me ? +getComputedStyle(me).zIndex : null,
        glow: el('hm_d_mushlamp').classList.contains('hm-glows'), night: !!document.querySelector('.hm-scene.hm-night'), lamp: T.dz().find((q) => q.id === 'hm_lamp') }; });
    ok(r.all === 6, `six pieces from the save stand in the house (${r.all})`);
    ok(r.behind && !r.front, `you walk round the piano at the back of the 客厅, but a wardrobe across the front strip (y > ${r.passY.toFixed(1)}), where you go between rooms, never blocks the way`);
    ok(r.rug < r.actor && r.wall < r.rug && r.piano > r.rug, `a rug lies under the two of you (z ${r.rug} < ${r.actor}), the star lights hang behind everything (${r.wall}), the piano stands by where it is (${r.piano})`);
    ok(r.night && r.glow, 'at night the mushroom lamps glow like the house\'s own lamps');
    ok(r.lamp && !r.lamp.placed && Math.abs(r.lamp.y - 98.6) < .01, `the 花园小路灯 you already had stands in its old place until you move it (${r.lamp && r.lamp.x}, ${r.lamp && r.lamp.y})`);
    // a walk from beside the piano to the far side of the 客厅 goes round the front of the furniture, never behind it
    // (since v-109 the floor behind the sofa, the piano and the TV is not a place to stand)
    const walk = await p.evaluate(() => { const T = HomeGame.test; T.teleport(73, 0, 81); const end = T.nearFree(0, 42, 82), path = T.route(end[0], end[1], 0), pts = [{ x: 73, y: 81 }, ...path]; let bad = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / .2); for (let k = 1; k <= n; k++) if (T.blocked(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, 0)) bad++; } return { pts: path.map((q) => [+q.x.toFixed(1), +q.y.toFixed(1)]), bad }; });
    ok(walk.pts.length >= 2 && walk.pts.some((q) => q[1] > 89) && walk.bad === 0, `a walk from beside the piano to the far side goes round the front of the furniture, every step on free floor (${JSON.stringify(walk)})`);
    // where a piece may stand, the house's way: never inside the bed, a pot or the pond; a rug may lie under the bed; a wide
    // piece stays inside the walls at any depth; a picture keeps clear of the window
    const pl = await p.evaluate(() => { const T = HomeGame.test, g = T.geo(), hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
      const bed = T.obst().find((o) => (o.kind || o.what) === 'bed' && o.fi === 1), bedR = { x0: bed.x0 + 1.2, x1: bed.x1 - 1.2, y0: (bed.py0 != null ? bed.py0 : bed.y0) + .5, y1: bed.y1 - .5 };
      const ward = T.dzFree('hm_d_wardrobe', (bedR.x0 + bedR.x1) / 2, bedR.y1 - .3), wardR = T.dzRect('hm_d_wardrobe', ward[0], ward[1]);
      const pot = T.obst().find((o) => o.what === 'pot' && o.fi === 0), potR = { x0: pot.x0 + 1.2, x1: pot.x1 - 1.2, y0: pot.y0 + .5, y1: pot.y1 - .5 };
      const bush = T.dzFree('hm_d_bush', (potR.x0 + potR.x1) / 2, potR.y1 - .2), bushR = T.dzRect('hm_d_bush', bush[0], bush[1]);
      const pond = { x0: 3, x1: 27, y0: 93.6, y1: 98.6 }, fnt = T.dzFree('hm_d_fountain', 15, 96), fntR = T.dzRect('hm_d_fountain', fnt[0], fnt[1]), pic = T.dzFree('hm_d_picnic', 15, 96), picR = T.dzRect('hm_d_picnic', pic[0], pic[1]);
      const rug = T.dzFree('hm_d_ruground', (bedR.x0 + bedR.x1) / 2, bedR.y1 - .3);
      const F0 = g.floors[0], y = 84, pi = T.dzClamp('hm_d_piano', 30, y), u = (F0.front - y) / (F0.front - F0.back), half = T.DECO.piano.w * T.depth(y, 0) / 2 * .86;
      const win = (() => { const r = { x0: 40, x1: 92, top: 24, f: 1, win: [.36, 7, 7.5] }, F1 = g.floors[1], dx = Math.min(4.2, 52 * .12), a0 = r.x0 + dx, b0 = r.x1 - dx, top = r.top + 2.4, cx = a0 + (b0 - a0) * .36, wy = top + (F1.back - top) * .22; return { x0: cx - 3.5, x1: cx + 3.5, y0: wy, y1: wy + 7.5, cx, cy: wy + 4 }; })();
      const pc = T.dzFree('hm_d_picture', win.cx, win.cy + 4), pcR = T.dzRect('hm_d_picture', pc[0], pc[1]);
      return { ward: !hit(wardR, bedR), bush: !hit(bushR, potR), fnt: !hit(fntR, pond), picnic: !hit(picR, pond), rug: Math.abs(rug[0] - (bedR.x0 + bedR.x1) / 2) < .1, piano: pi[0] - half >= 40 + Math.min(4.2, 52 * .12) * u - .01, pc: !hit(pcR, win), pi, pcp: pc }; });
    ok(pl.ward && pl.bush, 'a piece dropped on the bed or on a pot slides to the nearest clear spot, the house\'s own footprints');
    ok(pl.fnt && pl.picnic, 'nothing goes in the pond — not even the picnic blanket');
    ok(pl.rug, 'a rug may lie under the bed');
    ok(pl.piano, `a wide piece stays inside the walls, which lean in towards the back (the piano at ${pl.pi.map((v) => v.toFixed(1))})`);
    ok(pl.pc, `a picture keeps clear of the window (${pl.pcp.map((v) => v.toFixed(1))})`);
    // while you drag, where it may go glows; it goes when you let go
    await p.evaluate(() => HomeGame.test.arrOpen('hm_d_mushlamp')); await sleep(400);
    const mb = await p.evaluate(() => { const e = document.querySelector('.hm-dz-item[data-dz="hm_d_mushlamp"]').getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height * .6]; });
    await p.mouse.move(mb[0], mb[1]); await p.mouse.down(); for (let k = 1; k <= 6; k++) { await p.mouse.move(mb[0] - k * 6, mb[1]); await sleep(16); }
    const glow = await p.evaluate(() => ({ zones: document.querySelectorAll('.hm-dz-zones polygon').length, lift: !!document.querySelector('.hm-dz-drag') }));
    await p.mouse.up(); await sleep(300);
    const after = await p.evaluate(() => document.querySelectorAll('.hm-dz-zones').length);
    ok(glow.zones >= 2 && glow.lift && after === 0, `while dragging, the lawns it may go on glow (${glow.zones}) and the piece lifts; they go when you let go`);
    await p.evaluate(() => HomeGame.test.arrClose()); await sleep(200);
    // the lamp moves too, and goes back to its old place
    await p.evaluate(() => HomeGame.test.arrOpen('hm_lamp')); await sleep(400);
    await p.evaluate(() => HomeGame.test.act({ t: 'place', k: 'hm_lamp', x: 22, y: 97, fl: 0 })); await sleep(300);
    const lm = await p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_lamp'));
    await p.click('.hm-dz-tool [data-a="arr-stow"]'); await sleep(300);
    const lm2 = await p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_lamp'));
    ok(lm.placed && lm.x === 22 && !lm2.placed && Math.abs(lm2.y - 98.6) < .01, `the lamp can be moved, and 「放回原处」 puts it back in its row (${lm.x} → ${lm2.x})`);
    // the keyboard: ← moves the piece you picked, F turns it, Delete puts it away, Esc is 完成
    await p.evaluate(() => HomeGame.test.arrPick('hm_d_piano')); await sleep(300);
    const k0 = await p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_d_piano'));
    await p.keyboard.press('ArrowLeft'); await sleep(150); await p.keyboard.press('f'); await sleep(150);
    const k1 = await p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_d_piano'));
    await p.keyboard.press('Delete'); await sleep(150);
    const k2 = await p.evaluate(() => HomeGame.test.dz().some((q) => q.id === 'hm_d_piano'));
    await p.keyboard.press('Escape'); await sleep(200);
    const k3 = await p.evaluate(() => ({ arr: HomeGame.test.arr(), open: !!HomeGame.test.state() }));
    ok(k1.x < k0.x && k1.fl && !k2 && !k3.arr && k3.open, `on a laptop: ← moves it (${k0.x} → ${k1.x}), F turns it, Delete puts it away, Esc is 完成 and leaves the house open`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // during a festival the shop opens on 节日
  {
    const { p, ctx } = await open(browser, { when: '2026-12-20T15:00:00', data: seed({ owned: ['hm_lv2'], entries: POINTS(3000) }) });
    await enter(p); await sheet(p, 'shop');
    const on = await p.evaluate(() => document.querySelector('.hm-sheet .hm-dz-tab.on').dataset.shopTab);
    ok(on === 'fest', `in the week before 圣诞 the shop opens on its 节日 tab (${on})`);
    await ctx.close();
  }
  // every screen, both themes: the top bar and the tray fit, the house above the tray, nothing off the side; reduced motion
  for (const [w, h, theme, reduced] of [[360, 740, 'light', false], [390, 844, 'dark', false], [844, 390, 'light', false], [1280, 800, 'dark', true]]) {
    const { p, ctx, errs } = await open(browser, { w, h, theme, reduced, data: seed({ owned: PIECES, save: { data: { v: 1, pots: [], picked: 0, album: {}, log: [], pos: {}, deco: { hm_d_fountain: [12, 95, 0] } }, rev: 1 } }) });
    await enter(p);
    await p.evaluate(() => HomeGame.test.arrOpen('hm_d_fountain')); await sleep(500);
    const m = await p.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), top = q('.hm-dz-top'), tray = q('.hm-dz-tray'), band = q('.hm-band'), row = document.querySelector('.hm-dz-cards');
      const water = document.querySelector('.hm-dz-item .hm-dz-u-water'), bg = getComputedStyle(document.querySelector('.hm-dz-tray')).backgroundColor;
      return { inX: top.left >= 0 && top.right <= innerWidth && tray.left >= 0 && tray.right <= innerWidth, inY: top.top >= 0 && tray.bottom <= innerHeight, above: band.bottom <= tray.top + 1, under: band.top >= top.bottom - 1 || band.top > 0,
        side: tray.top < 70 && top.right <= tray.left && HomeGame.test.viewW() <= tray.left, house: Math.round(band.height),
        over: document.documentElement.scrollWidth - innerWidth, scrolls: row.scrollWidth > row.clientWidth || row.scrollHeight > row.clientHeight, cards: row.children.length, anim: water ? getComputedStyle(water).animationName : 'none', bg }; });
    if (h < 520 && w > h) ok(m.inX && m.inY && m.side && m.over <= 0, `${w}×${h} ${theme}: held sideways the tray stands at the right, the top bar beside it, the house keeps its height (${JSON.stringify({ side: m.side, house: m.house, over: m.over })})`);
    else ok(m.inX && m.inY && m.above && m.over <= 0, `${w}×${h} ${theme}: the top bar and the tray on the screen, the house above the tray, nothing off the side (${JSON.stringify({ above: m.above, over: m.over })})`);
    if (w === 390) ok(m.scrolls, `…the tray's row scrolls sideways when there are more pieces than fit (${m.cards} cards)`);
    if (reduced) ok(m.anim === 'none', `reduced motion: the fountain's water stands still (${m.anim})`);
    else if (w === 360) ok(m.anim !== 'none', `the fountain's water runs (${m.anim})`);
    if (theme === 'dark') ok(!/255, 255, 255/.test(m.bg), `dark: the tray is the house's dark card (${m.bg})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  }

  if (want(14)) {
  console.log('\n14. The night sky: stars that twinkle, the real moon, 流星 the same on both phones, a wish (asked 2026-11-30)');
  const night = '2026-11-25T21:30:00', shower = '2026-12-13T22:40:00';
  // by day: no stars, no moon drawing, nothing waiting to fall
  {
    const { p, ctx, errs } = await open(browser);
    await enter(p); await sleep(300);
    const d = await p.evaluate(() => ({ ...HomeGame.test.sky(), shown: getComputedStyle(document.querySelector('.hm-sky .hm-star')).display }));
    ok(d.shown === 'none' && !d.moon && !d.armed && !d.flying, `by day the stars are hidden, the sun is the sun, and no 流星 waits (${JSON.stringify({ shown: d.shown, moon: d.moon, armed: d.armed })})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // a night: thirty stars that twinkle, four bright ones, the moon as it really is tonight
  {
    const { p, ctx, errs } = await open(browser, { when: night, theme: 'time' });
    await enter(p); await sleep(400);
    const d = await p.evaluate(() => {
      const sky = HomeGame.test.sky(), stars = [...document.querySelectorAll('.hm-sky .hm-star')];
      const running = stars.filter((e) => e.getAnimations().some((a) => a.playState === 'running')).length;
      const home = document.querySelector('.sky-bg .moon svg'), mine = document.querySelector('.hm-sun.hm-moon svg');
      return { ...sky, shown: stars.filter((e) => getComputedStyle(e).display !== 'none').length, running, same: !!home && !!mine && home.outerHTML === mine.outerHTML };
    });
    ok(d.stars === 30 && d.shown === 30 && d.spk === 4, `30 stars at night, 4 of them four-pointed (${d.shown} shown)`);
    ok(d.running === 30, `every star twinkles (${d.running} running)`);
    ok(d.moon && d.same, 'the moon is drawn as it really is tonight — the same drawing as the home sky\'s (§7.15)');
    ok(d.armed && !d.shower, `a 流星 is waiting to fall; an ordinary night is no shower (${JSON.stringify({ armed: d.armed, shower: d.shower })})`);
    // the schedule: the same on any phone with the same couple; about one every 25 s; a shower night several a slot
    const sch = await p.evaluate(() => { const T = HomeGame.test, s0 = Math.floor(Date.now() / 15000); let n = 0, bad = 0, sh = [];
      for (let s = s0; s < s0 + 400; s++) for (const m of T.meteorsIn(s, '')) { n++; if (m.x < .03 || m.x > .97 || m.y < .03 || m.y > .35 || m.dur < 650 || m.dur > 1300 || !(m.a >= 16 && m.a <= 38 || m.a >= 142 && m.a <= 164) || m.t < s * 15000 || m.t >= (s + 1) * 15000) bad++; }
      for (let s = s0; s < s0 + 100; s++) sh.push(T.meteorsIn(s, '双子座').length);
      return { per: n / 400, bad, min: Math.min(...sh), max: Math.max(...sh), list: JSON.stringify(T.meteorsIn(s0 + 3, '')) + JSON.stringify(T.meteorsIn(s0 + 7, '双子座')), s0 }; });
    ok(sch.per > .5 && sch.per < .7 && !sch.bad, `an ordinary night: ${(sch.per * 4).toFixed(1)} a minute, each one inside the sky, falling down and sideways (${sch.bad} out of bounds)`);
    ok(sch.min >= 2 && sch.max <= 4, `a shower night: ${sch.min}–${sch.max} in every 15 s`);
    const { p: p2, ctx: c2 } = await open(browser, { when: night, theme: 'time', w: 1280, h: 800 });
    await enter(p2);
    const other = await p2.evaluate((s0) => JSON.stringify(HomeGame.test.meteorsIn(s0 + 3, '')) + JSON.stringify(HomeGame.test.meteorsIn(s0 + 7, '双子座')), sch.s0);
    ok(other === sch.list, 'another phone (another screen) works out exactly the same 流星 — nothing has to be sent');
    await c2.close();
    // the real showers, by the evening their peak night begins (±1), across a new year; after midnight it is still last night
    const cal = await p.evaluate(() => { const T = HomeGame.test; return ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2027-01-02', '2027-01-04', '2026-12-31', '2026-08-12', '2026-11-17', '2026-11-25', '2027-05-05', '2026-10-21'].map((d) => T.showerOf(d)); });
    ok(JSON.stringify(cal) === JSON.stringify(['双子座', '双子座', '双子座', '', '象限仪座', '象限仪座', '', '英仙座', '狮子座', '', '宝瓶座η', '猎户座']), `the meteor-shower calendar (${cal.join(',')})`);
    await p.clock.setFixedTime(new Date('2026-12-14T02:10:00+08:00'));
    ok(await p.evaluate(() => HomeGame.test.nightOf('2026-12-14')) === '2026-12-13', 'at 02:10 it is still the night that began the evening before');
    await p.clock.setFixedTime(new Date(night + '+08:00'));
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // a shower night: it says so once, and a 流星 falls by itself at its moment — behind the house, then gone
  {
    const { p, ctx, errs } = await open(browser, { when: shower, theme: 'time' });
    await enter(p);
    await p.waitForFunction(() => /双子座流星雨/.test(document.querySelector('.hm-toast')?.textContent || ''), null, { timeout: 4000 }).then(() => ok(true, 'a shower night says so when you come home: 「今晚是双子座流星雨」'), () => ok(false, 'a shower night says so when you come home'));
    await p.evaluate(() => { window.__met = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('hm-meteor')) window.__met.push({ parent: n.parentElement.className, at: performance.now() }); }).observe(document.querySelector('.hm-sky'), { childList: true }); });
    const m = await p.evaluate(() => HomeGame.test.sky().next);
    await p.clock.setFixedTime(new Date(m.t - 400)); await p.evaluate(() => HomeGame.test.tick());
    await sleep(1100);
    const seen = await p.evaluate(() => window.__met);
    ok(seen.length >= 1 && seen[0].parent === 'hm-sky', `a 流星 falls on its own at its moment, in the sky behind the house (${JSON.stringify(seen[0] || null)})`);
    await sleep(1600);
    ok(await p.evaluate(() => HomeGame.test.sky().flying) === 0, 'and is gone again once it has fallen');
    await p.evaluate(() => HomeGame.close()); await sleep(300); await enter(p); await sleep(2600);
    ok(!/流星雨/.test(await toast(p)), 'coming home again the same night, it is not said twice');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // a wish: a tap on the open sky while a 流星 is in it — not a walk; once a 流星 each; after it, a tap walks again
  {
    const { p, ctx, errs } = await open(browser, { when: night, theme: 'time' });
    await enter(p); await idle(p); await settle(p);
    const sky = await p.evaluate(() => { const T = HomeGame.test, L = T.LVS[T.state().lv], [rx0, rx1, ra] = L.roof; return { x: (rx0 + rx1) / 2, y: ra - 8, air: T.inAir((rx0 + rx1) / 2, ra - 8), wall: T.inAir((rx0 + rx1) / 2, L.floors[0].back - 4) }; });
    ok(sky.air && !sky.wall, 'the open sky is above the roof; a wall is not sky');
    const [sx, sy] = await screenAt(p, sky.x, sky.y);
    const onScene = await p.evaluate(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && !!t.closest('.hm-scene') && !t.closest('button'); }, [sx, sy]);
    ok(onScene, 'that point is open sky on the screen (no button over it)');
    const before = (await st(p)).cs;
    await p.evaluate(() => HomeGame.test.fly({ id: 77, t: Date.now(), x: .3, y: .12, a: 26, len: 1, dist: .4, dur: 900 }));
    await p.mouse.click(sx, sy); await sleep(250);
    const w1 = await p.evaluate(() => ({ live: HomeGame.test.sky().live, say: [...document.querySelectorAll('.hm-say')].map((e) => e.textContent) }));
    const after = (await st(p)).cs;
    ok(w1.live && w1.live.wished.cs === 1 && w1.say.some((t) => /许了个愿/.test(t)), `a tap on the sky while a 流星 falls makes a wish (${w1.say.join(' / ')})`);
    ok(Math.abs(after.x - before.x) < .01 && !after.path, 'and does not walk you anywhere');
    await p.mouse.click(sx, sy); await sleep(200);
    ok(await p.evaluate(() => document.querySelectorAll('.hm-say').length) === w1.say.length, 'one wish a 流星: a second tap on the same one does nothing more');
    await sleep(2600);
    await p.mouse.click(sx, sy); await sleep(300);
    const s2 = (await st(p)).cs;
    ok(!(await p.evaluate(() => HomeGame.test.sky().live)) && (s2.path || Math.abs(s2.x - before.x) > .5), 'once it has gone, a tap on the sky walks you to the back of the floor as before');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // reduced motion: the stars stand still and nothing falls; 中秋 keeps its big golden moon; other screens and themes
  {
    const { p, ctx, errs } = await open(browser, { when: night, theme: 'time', reduced: true });
    await enter(p); await sleep(300);
    const d = await p.evaluate(() => { HomeGame.test.fly({ id: 5, t: Date.now(), x: .3, y: .1, a: 25, len: 1, dist: .3, dur: 800 }); return { ...HomeGame.test.sky(), anim: [...document.querySelectorAll('.hm-sky .hm-star')].filter((e) => e.getAnimations().length).length }; });
    ok(d.stars === 30 && !d.anim && !d.armed && !d.flying, `reduced motion: the stars are there and stand still, no 流星 (${JSON.stringify({ anim: d.anim, armed: d.armed, flying: d.flying })})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  {
    const { p, ctx, errs } = await open(browser, { when: '2026-09-25T21:00:00', theme: 'time' });
    await enter(p); await sleep(300);
    const d = await p.evaluate(() => ({ moon: HomeGame.test.sky().moon, fest: HomeGame.test.state().fest, w: document.querySelector('.hm-sun').getBoundingClientRect().width }));
    ok(d.fest === 'midautumn' && !d.moon && d.w > 50, `中秋 night keeps its big golden full moon (${JSON.stringify(d)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  for (const [w, h, theme] of [[360, 740, 'light'], [844, 390, 'dark'], [1280, 800, 'light']]) {
    const { p, ctx, errs } = await open(browser, { when: night, theme, w, h });
    await enter(p); await sleep(300);
    const d = await p.evaluate(() => { HomeGame.test.fly({ id: 9, t: Date.now(), x: .9, y: .3, a: 160, len: 1.3, dist: .48, dur: 1300 });
      const el = document.querySelector('.hm-meteor'), an = el && el.getAnimations()[0]; if (an) { an.pause(); an.currentTime = 0; }
      const r0 = el ? el.getBoundingClientRect() : null; if (an) an.currentTime = 1290; const r1 = el ? el.getBoundingClientRect() : null;
      const sky = document.querySelector('.hm-sky').getBoundingClientRect();
      return { ...HomeGame.test.sky(), r0: r0 && [r0.left, r0.top], r1: r1 && [r1.left, r1.top], sky: [sky.left, sky.top, sky.right, sky.bottom], over: document.documentElement.scrollWidth - innerWidth }; });
    const inSky = d.r0 && d.r1 && [d.r0, d.r1].every(([x, y]) => x >= d.sky[0] - 2 && x <= d.sky[2] + 2 && y >= d.sky[1] - 2 && y <= d.sky[3] + 2);
    ok(d.moon && d.stars === 30 && inSky && d.over <= 0, `${w}×${h} ${theme}: the moon and the stars, and a 流星 from the far side stays in the sky from start to end (${JSON.stringify({ r0: d.r0 && d.r0.map(Math.round), r1: d.r1 && d.r1.map(Math.round), sky: d.sky.map(Math.round) })})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  }

  if (want(15)) {
  console.log('\n15. 🔊 小音箱 · 💻 小电脑 · 🎹 小钢琴 (asked 2026-11-30)');
  const AV = ['hm_lv2', 'hm_lv3', 'hm_d_speaker', 'hm_d_computer', 'hm_d_piano'];
  const DECO_AT = { hm_d_computer: [48, 80.6, 0], hm_d_speaker: [70, 80.4, 0], hm_d_piano: [62, 48.5, 0] };
  const avSave = (deco = DECO_AT) => ({ data: { v: 1, pots: [], picked: 0, album: {}, log: [], pos: { char1: { x: 60, y: 87, f: 0 } }, deco }, rev: 1 });
  const av = (p) => p.evaluate(() => HomeGame.test.av());
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: AV, save: avSave(), entries: POINTS(3000) }) });
    await enter(p); await sleep(400);
    // the catalog and the shop: both in 🏠 房子 › 屋里; the 小书桌 has no computer of its own any more
    const cat = await p.evaluate(() => { const D = HomeGame.test.DECO; return { sp: D.speaker && D.speaker.price, cp: D.computer && D.computer.price, desk: /<rect x="34" y="30" width="28" height="19"/.test(D.desk.art) }; });
    ok(cat.sp === 120 && cat.cp === 200 && !cat.desk, `the 小音箱 (🪙 ${cat.sp}) and the 小电脑 (🪙 ${cat.cp}) are for sale, and the 小书桌 lost its dead monitor`);
    await sheet(p, 'house'); await p.click('.hm-sheet [data-house-tab="room"]'); await sleep(150);
    const inShop = await p.evaluate(() => ({ sp: !!document.querySelector('.hm-sheet [data-dz-go="hm_d_speaker"]'), cp: !!document.querySelector('.hm-sheet [data-dz-go="hm_d_computer"]') }));
    ok(inShop.sp && inShop.cp, 'both are in 🏠 房子 › 屋里 (owned here: 去摆)');
    await p.click('.hm-sheet [data-a="close-sheet"]'); await sleep(150);
    // the room: the pieces take a tap; nothing plays before anyone asks
    const s0 = await av(p);
    ok(s0.list.length >= 10 && s0.list[0] === 'f_rhw' && s0.list.includes('t_star') && !s0.list.includes('t_bells') && !(s0.mu && s0.mu.on), `the list: the app's 4 songs, then the music box (${s0.list.length}; 铃儿响叮当 only at 圣诞); nothing playing yet`);
    const tunes = await p.evaluate(() => HomeGame.test.TUNES.map((t) => ({ id: t.id, ...HomeGame.test.tuneOf(t.id) })));
    ok(tunes.every((t) => t.n > 10 && t.loop > 8 && t.d >= t.loop && Math.abs(t.bassLen - t.loop) < .01), `every music-box tune has a melody and a bass the same length (${tunes.map((t) => t.id.slice(2) + ' ' + t.loop.toFixed(0) + 's').join(', ')})`);
    // the speaker: a tap walks you over and starts the first song; the speaker lights; the app's own song waits
    await settle(p);
    const sp = await p.evaluate(() => { const r = document.querySelector('.hm-dz-item[data-av="speaker"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .5]; });
    await p.mouse.click(sp[0], sp[1]);
    await p.waitForFunction(() => { const a = HomeGame.test.av(); return a.mu && a.mu.on; }, null, { timeout: 8000 }).catch(() => {});
    await sleep(700);
    const s1 = await av(p);
    ok(s1.mu && s1.mu.on && s1.now.id === 'f_rhw' && s1.src && s1.src.k === 'speaker', `a tap on the 小音箱 walks you to it and plays the first song from it (${s1.now && s1.now.id})`);
    ok(s1.au.ctx && s1.au.unlocked && /Right%20Here|Right Here/.test(s1.au.url) && s1.au.held, `through the phone's sound (Web Audio), the file is the app's own; the app's ♫ waits (${s1.au.url})`);
    const lit = await p.evaluate(() => ({ on: document.querySelector('.hm-dz-item[data-av="speaker"]').classList.contains('hm-av-on'), scr: document.querySelector('.hm-dz-item[data-av="computer"] .hm-av-scr').dataset.k, pill: !document.querySelector('.hm-av-now').hidden && document.querySelector('.hm-av-now .hm-av-t').textContent, pet: document.querySelector('.hm-pet') ? document.querySelector('.hm-pet').classList.contains('hm-groove') : null }));
    ok(lit.on && lit.scr === 'music' && /Right Here Waiting/.test(lit.pill || ''), `the speaker lights up, the computer's screen shows the music, the bar under the menus says what is on (「${lit.pill}」)`);
    ok(lit.pet === null || lit.pet === true, 'the pet sways to it');
    // where you stand: loud by it, a wall, a floor, the garden — and left / right
    const h = await p.evaluate(() => { const T = HomeGame.test; return { near: T.avHear(68, 87, 0), far: T.avHear(46, 89, 0), kit: T.avHear(122, 87, 0), up: T.avHear(66, 52, 1), out: T.avHear(18, 90, 0) }; });
    ok(h.near.g > h.far.g && h.far.g > h.kit.g && h.kit.g > h.up.g * .9 && h.out.g < h.kit.g, `louder near it: ${['near', 'far', 'kit', 'up', 'out'].map((k) => k + ' ' + Math.round(h[k].g * 100) + '%').join(' · ')}`);
    ok(h.near.lp >= 20000 && h.kit.lp === 1500 && h.up.lp === 950 && h.out.lp === 650 && h.near.why === 'room' && h.kit.why === 'wall' && h.up.why === 'floor' && h.out.why === 'out', 'a wall muffles it, a floor more, outside most');
    ok(h.far.pan > 0 && h.kit.pan < 0, `it comes from where the speaker is: on your right from the far end of the room (${h.far.pan.toFixed(2)}), on your left from the kitchen (${h.kit.pan.toFixed(2)})`);
    // the music box: the phone plays it itself
    await p.evaluate(() => HomeGame.test.avPlay('t_star')); await sleep(600);
    const box = await av(p);
    ok(box.now.id === 't_star' && box.au.synth === 't_star' && box.au.paused, `a music-box tune is played by the phone itself, the file paused (${box.au.synth})`);
    // the computer: tap → its screen, four tabs; ✕ closes it and the music goes on
    await p.evaluate(() => HomeGame.test.avUse('computer')); await sleep(400);
    const scr = await p.evaluate(() => ({ open: !document.querySelector('.hm-av-mon').hidden, tabs: [...document.querySelectorAll('.hm-av-tab')].map((b) => b.textContent), rows: document.querySelectorAll('.hm-av-pane [data-song]').length, add: !!document.querySelector('.hm-av-pane [data-a="av-add"]') }));
    ok(scr.open && scr.tabs.join('|') === '🎵 音乐|🖼️ 相册|🎬 小电影|📺 一起看' && scr.rows >= 10, `the computer opens its screen: ${scr.tabs.join(' ')} (${scr.rows} songs)`);
    ok(scr.add, 'demo mode can add a song (＋ 加一首)');
    await p.click('.hm-av-pane [data-song="f_aty"]'); await sleep(500);
    ok((await av(p)).now.id === 'f_aty', 'a song tapped on the screen plays');
    await p.click('[data-avtab="photo"]'); await sleep(400);
    const ph = await p.evaluate(() => document.querySelector('.hm-av-pane').textContent);
    ok(/还没有照片/.test(ph), 'no photos yet: 相册 says how to get some');
    await p.click('[data-avtab="film"]'); await sleep(500);
    const fl = await p.evaluate(() => [...document.querySelectorAll('.hm-av-film b')].map((b) => b.textContent));
    ok(fl.length >= 1, `小电影 lists the films (${fl.join(' / ')})`);
    // 🎬 one 周年 film, from 两周年 on: before its day it is locked with a countdown and won't play; on its day it unlocks
    // by itself (asked 2026-11-30: 「skip 一周年 only show 二周年 and future … lock until 24-12-2026 only can auto unlock」)
    const anvRows = () => p.evaluate(() => [...document.querySelectorAll('.hm-av-film')].filter((r) => /周年|千天/.test(r.textContent)).map((r) => ({ n: r.querySelector('b').textContent, lock: (r.querySelector('.hm-av-lock') || {}).textContent || '', play: !!r.querySelector('[data-film^="anniv"]') })));
    const lk = await anvRows();
    const lkPlay = await p.evaluate(async () => ({ play: await window.HomeGame.test.api().playFilm('anniv', ''), film: !!document.getElementById('anv-root') }));
    ok(lk.length === 1 && /两周年/.test(lk[0].n) && /^🔒 还有 \d+ 天/.test(lk[0].lock) && !lk[0].play && lkPlay.play === false && !lkPlay.film, `before 12-24: only 两周年, locked, won't play (${lk.map((r) => r.n + ' ' + r.lock).join(' / ')}; no 一周年)`);
    await at(p, '2026-12-25T10:00:00'); await p.click('[data-avtab="music"]'); await p.click('[data-avtab="film"]'); await sleep(500);
    const unl = await anvRows();
    ok(unl.length === 1 && /两周年/.test(unl[0].n) && unl[0].play && !unl[0].lock, `from 12-24 it unlocks by itself: 两周年 · ▶ 重看 (${unl.map((r) => r.n).join(' / ')})`);
    const opened = await p.evaluate(async () => { const ok = await window.HomeGame.test.api().playFilm('anniv', ''); await new Promise((r) => setTimeout(r, 300)); const f = !!document.getElementById('anv-root'); if (f) App.closeAnniversary(); return ok && f; });
    ok(opened, '…and 重看 plays it');
    await sleep(700); await at(p, '2026-11-25T15:00:00');
    await p.click('[data-avtab="watch"]'); await sleep(300);
    const ids = await p.evaluate(() => ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtu.be/dQw4w9WgXcQ', 'youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://example.com/x', 'hello'].map((u) => HomeGame.test.ytId(u)));
    ok(ids.slice(0, 4).every((x) => x === 'dQw4w9WgXcQ') && !ids[4] && !ids[5], `YouTube links in every shape are read; anything else is refused (${ids.join(',')})`);
    await p.keyboard.press('Escape'); await sleep(200);
    const after = await av(p);
    ok(!after.open && after.mu.on, 'Esc closes the screen; the music goes on');
    // pause, mute, the next song (deterministic: both phones work out the same one)
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(300);
    const pz = await av(p);
    ok(!pz.mu.on && pz.au.paused && !pz.au.held, 'pause: the music stops, and the app\'s ♫ may play again');
    const nx = await p.evaluate(() => [HomeGame.test.songAfter('f_rhw', 'list', 1), HomeGame.test.songAfter('t_star', 'one', 1), HomeGame.test.songAfter('f_rhw', 'shuf', 12345), HomeGame.test.songAfter('f_rhw', 'shuf', 12345)]);
    ok(nx[0] === 'f_aty' && nx[1] === 't_star' && nx[2] === nx[3] && nx[2] !== 'f_rhw', `after a song: the next / the same / a shuffle both phones pick alike (${nx.join(', ')})`);
    // 🎵 我们的歌单: one checklist both phones share, and names of your own (asked 2026-11-30)
    await p.evaluate(() => HomeGame.test.avOpen('music')); await sleep(300);
    const pane = (q) => p.evaluate((q) => [...document.querySelectorAll('.hm-av-pane ' + q)].map((e) => e.textContent.trim()), q);
    const pl0 = await p.evaluate(() => ({ head: document.querySelector('.hm-av-pane .hm-av-h span').textContent, n: document.querySelectorAll('.hm-av-pane [data-song]').length, ed: !!document.querySelector('.hm-av-pane [data-a="av-edit"]') }));
    ok(pl0.ed && /我们的歌单 · \d+ 首/.test(pl0.head) && pl0.n >= 10, `the list says how many it holds and has ✏️ 编辑歌单 (${pl0.head})`);
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(200);
    const ed = await p.evaluate(() => ({ chk: document.querySelectorAll('.hm-av-pane [data-chk]').length, on: document.querySelectorAll('.hm-av-pane [data-chk][aria-checked="true"]').length, ren: document.querySelectorAll('.hm-av-pane [data-ren]').length, all: [...document.querySelectorAll('.hm-av-pane [data-all]')].map((b) => b.textContent) }));
    ok(ed.chk === pl0.n && ed.on === ed.chk && ed.ren === ed.chk && ed.all.join('|') === '全部取消|全部取消', `编辑歌单: every song with a tick and ✏️, 全部取消 for each group (${ed.chk} songs)`);
    await p.evaluate(() => HomeGame.test.avPlay('f_hbd')); await sleep(300);
    await p.click('.hm-av-pane [data-chk="f_hbd"]'); await sleep(400);
    const un = await p.evaluate(() => ({ av: HomeGame.test.av(), after: HomeGame.test.songAfter('f_hbd', 'list', 1), pl: HomeGame.test.pl(), saved: HomeGame.test.plSaved(), box: document.querySelector('.hm-av-pane [data-chk="f_hbd"]').getAttribute('aria-checked') }));
    ok(un.box === 'false' && !un.av.list.includes('f_hbd') && un.pl.off.includes('f_hbd'), 'untick 生日快乐: it is off the list');
    ok(un.av.now.id === 'f_hbd' && un.av.mu.on && un.after === 'f_poc', `the song playing plays on, and after it comes the next ticked one (${un.after})`);
    ok(await p.waitForFunction(() => (HomeGame.test.plSaved() || { off: [] }).off.includes('f_hbd'), null, { timeout: 5000 }).then(() => true, () => false), 'the list is saved with the house');
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(200);
    const shown = await p.evaluate(() => ({ ids: [...document.querySelectorAll('.hm-av-pane [data-song]')].map((b) => b.dataset.song), note: document.querySelector('.hm-av-pane .hm-av-note2').textContent }));
    ok(!shown.ids.includes('f_hbd') && /还有 1 首没打勾/.test(shown.note), `完成: 生日快乐 is hidden, and the list says one more waits in the editor (${shown.ids.length} shown)`);
    // a whole group at once; never the last song
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(200);
    ok((await pane('[data-all="ours"]'))[0] === '全部打勾', 'a group with one unticked offers 全部打勾');
    await p.click('.hm-av-pane [data-chk="f_hbd"]'); await sleep(300);
    ok((await p.evaluate(() => HomeGame.test.av().list)).includes('f_hbd') && (await pane('[data-all="ours"]'))[0] === '全部取消', 'tick it again: back on the list');
    await p.click('.hm-av-pane [data-all="box"]'); await sleep(300);
    const g1 = await p.evaluate(() => HomeGame.test.av().list);
    ok(g1.join() === 'f_rhw,f_aty,f_hbd,f_poc', `八音盒 全部取消: the music box is off the list in one tap (${g1.join(', ')})`);
    await p.click('.hm-av-pane [data-all="ours"]'); await sleep(300);
    const g2 = await p.evaluate(() => { const m = document.querySelector('.hm-av-say'), r = m.getBoundingClientRect(), sc = document.querySelector('.hm-av-scrn').getBoundingClientRect(); return { list: HomeGame.test.av().list, toast: m.textContent, hid: m.hidden, inside: r.width > 40 && r.left >= sc.left && r.right <= sc.right && r.top >= sc.top && r.bottom <= sc.bottom, house: document.querySelector('.hm-toast').hidden }; });
    ok(g2.list.length === 4 && /至少要留一首/.test(g2.toast), `the last group can't go too: 「${g2.toast}」`);
    ok(!g2.hid && g2.inside && g2.house, 'the message shows ON the computer\'s screen (the house\'s own toast is under it)');
    await p.click('.hm-av-pane [data-all="box"]'); await sleep(300);
    ok((await pane('[data-all="box"]'))[0] === '全部取消' && (await p.evaluate(() => HomeGame.test.av().list.length)) === 10, '全部打勾 puts them all back');
    // a name of your own: ✏️, type, Enter
    await p.click('.hm-av-pane [data-ren="f_rhw"]'); await sleep(200);
    const foc = await p.evaluate(() => { const i = document.querySelector('.hm-av-pane [data-r2="rename"]'); return i && document.activeElement === i && i.value === 'Right Here Waiting' && getComputedStyle(i).fontSize; });
    ok(foc === '16px', `✏️ opens a name box, ready to type, 16px so an iPhone doesn't zoom (${foc})`);
    await p.keyboard.press('Meta+A').catch(() => {}); await p.fill('.hm-av-pane [data-r2="rename"]', '等你的歌'); await p.keyboard.press('Enter'); await sleep(400);
    const rn = await p.evaluate(() => { const r = document.querySelector('.hm-av-pane [data-chk="f_rhw"]'); return { b: r.querySelector('b').textContent, sub: r.querySelectorAll('small')[0].textContent, pl: HomeGame.test.pl() }; });
    ok(rn.b === '等你的歌' && rn.sub === '原名 Right Here Waiting' && rn.pl.n.f_rhw === '等你的歌', `Enter saves it: 「${rn.b}」, ${rn.sub}`);
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(150);
    await p.evaluate(() => HomeGame.test.avPlay('f_rhw')); await sleep(400);
    const nm = await p.evaluate(() => ({ list: document.querySelector('.hm-av-pane [data-song="f_rhw"] b').textContent, now: document.querySelector('.hm-av-pane .hm-av-tt b').textContent }));
    ok(nm.list === '等你的歌' && nm.now === '等你的歌', 'the new name is on the list and on what is playing');
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(150);
    await p.click('.hm-av-pane [data-ren="f_aty"]'); await sleep(150);
    await p.keyboard.press('Escape'); await sleep(200);
    const esc = await p.evaluate(() => ({ open: HomeGame.test.av().open, box: !!document.querySelector('.hm-av-pane [data-r2="rename"]'), name: document.querySelector('.hm-av-pane [data-chk="f_aty"] b').textContent }));
    ok(esc.open && !esc.box && esc.name === 'A Thousand Years', 'Esc while naming puts the name box away and keeps the screen open');
    await p.click('.hm-av-pane [data-ren="f_rhw"]'); await sleep(150);
    await p.click('.hm-av-pane [data-a="av-renreset"]'); await sleep(300);
    ok((await p.evaluate(() => document.querySelector('.hm-av-pane [data-chk="f_rhw"] b').textContent)) === 'Right Here Waiting' && !(await p.evaluate(() => HomeGame.test.pl().n.f_rhw)), '「用原名」 gives it its own name back');
    await p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(150);
    await p.keyboard.press('Escape'); await sleep(200);
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(200);
    // 💃 跳舞 only while a song plays
    const dance0 = await p.evaluate(() => { const b = document.querySelector('.hm-acts [data-act="dance"]'); return b ? b.hidden : null; });
    ok(dance0 === true, '💞 互动\'s 跳舞 is hidden while nothing plays');
    // 🎹 the piano: keys, a note through the piano's own place
    await p.evaluate(() => HomeGame.test.avUse('piano')); await sleep(300);
    const kb = await p.evaluate(() => ({ open: !document.querySelector('.hm-piano').hidden, w: document.querySelectorAll('.hm-piano .hm-kw').length, b: document.querySelectorAll('.hm-piano .hm-kb').length }));
    ok(kb.open && kb.w === 10 && kb.b === 7, `the 小钢琴 opens ten white keys and their black keys (${kb.w} + ${kb.b})`);
    const key = await p.evaluate(() => { const r = document.querySelector('.hm-piano .hm-kw[data-pk="64"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .8]; });
    await p.evaluate(() => { window.__notes = 0; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('hm-av-note') && n.parentElement && n.parentElement.dataset.av === 'piano') window.__notes++; }).observe(document.querySelector('.hm-props'), { childList: true, subtree: true }); });
    if (process.env.DBG) console.log('under the key:', await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.className + ' ' + (e.dataset.pk || '')); }, key), key);
    await p.mouse.click(key[0], key[1]); await sleep(250);
    const note = await p.evaluate(() => window.__notes);
    ok(note >= 1, 'a key played: a note rises from the piano');
    await p.keyboard.press('Escape'); await sleep(150);
    ok(!(await av(p)).keys, 'Esc puts the keys away');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // only a speaker, no computer: the music plays and the bar runs it, but there is no screen to open (reported 2026-11-30)
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: ['hm_lv2', 'hm_lv3', 'hm_d_speaker'], save: avSave({ hm_d_speaker: [70, 80.4, 0] }), entries: POINTS(3000) }) });
    await enter(p); await sleep(300);
    await p.mouse.click(12, 400).catch(() => {});
    await p.evaluate(() => HomeGame.test.avPlay('f_rhw')); await sleep(500);
    const bar = await p.evaluate(() => { const b = document.querySelector('.hm-av-now'); return { on: HomeGame.test.av().mu.on, shown: !!b && !b.hidden }; });
    ok(bar.on && bar.shown, 'only a speaker: the music plays and the bar under the menus shows it');
    await p.click('.hm-av-now .hm-av-t'); await sleep(300);
    const s1 = await p.evaluate(() => ({ open: HomeGame.test.av().open, mon: !document.querySelector('.hm-av-mon').hidden }));
    ok(!s1.open && !s1.mon && /买一台 💻 小电脑/.test(await toast(p)), `…but its title opens no screen: no computer, no screen (「${await toast(p)}」)`);
    await p.evaluate(() => HomeGame.test.avOpen('watch')); await sleep(200);
    ok(!(await p.evaluate(() => HomeGame.test.av().open)), 'nothing else opens it either (一起看 included)');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // a computer put away while its screen is open: the screen closes with it
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: AV, save: avSave(), entries: POINTS(3000) }) });
    await enter(p); await sleep(300);
    await p.evaluate(() => HomeGame.test.avOpen('music')); await sleep(300);
    const was = await p.evaluate(() => HomeGame.test.av().open);
    await p.evaluate(() => HomeGame.test.act({ t: 'stow', k: 'hm_d_computer' })); await sleep(800);
    ok(was && !(await p.evaluate(() => HomeGame.test.av().open)), 'the computer put away: its screen closes');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // nothing to play from: no speaker and no computer out
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: AV, save: avSave({ hm_d_piano: [62, 48.5, 0] }), entries: POINTS(3000) }) });
    await enter(p); await sleep(300);
    await p.evaluate(() => HomeGame.test.avPlay('f_rhw')); await sleep(300);
    ok(!(await av(p)).mu.on && /摆出来/.test(await toast(p)), `with neither out, nothing plays and it says to put one out (「${await toast(p)}」)`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // reduced motion; the screen at 360 / 844×390 / 1280 in both themes
  for (const [w, h, theme, reduced] of [[360, 740, 'light', false], [844, 390, 'dark', false], [1280, 800, 'dark', true]]) {
    const { p, ctx, errs } = await open(browser, { w, h, theme, reduced, data: seed({ owned: AV, save: avSave(), entries: POINTS(3000) }) });
    await enter(p); await sleep(300);
    await p.evaluate(() => { HomeGame.test.avPlay('t_joy'); HomeGame.test.avOpen('music'); }); await sleep(500);
    const m = await p.evaluate(() => { const f = document.querySelector('.hm-av-bez').getBoundingClientRect(), x = document.querySelector('.hm-av-x').getBoundingClientRect();
      return { inX: f.left >= 0 && f.right <= innerWidth, inY: f.top >= 0 && f.bottom <= innerHeight + 1, x: x.width >= 30 && x.top >= 0, over: document.documentElement.scrollWidth - innerWidth,
        anim: getComputedStyle(document.querySelector('.hm-dz-item[data-av="speaker"] .hm-av-woof')).animationName }; });
    ok(m.inX && m.inY && m.x && m.over <= 0, `${w}×${h} ${theme}: the computer's screen fits, ✕ on screen (${JSON.stringify({ inX: m.inX, inY: m.inY })})`);
    if (reduced) ok(m.anim === 'none', `reduced motion: the speaker doesn't pulse (${m.anim})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // Reported 2026-12-01 from an iPad: choosing a song did nothing. The silent clip that unlocks the sound on the first tap
  // was an empty WAV, which Safari can't decode; the house then took the sound for locked and ignored every song no tap
  // of its own had started — the partner's pick, the next song — while the screen said it was on. Run with BROWSER=webkit:
  // Chrome decodes the empty clip and never showed it.
  {
    const { p, ctx, errs } = await open(browser, { w: 820, h: 1180, data: seed({ owned: AV, save: avSave(), entries: POINTS(3000) }) });
    await enter(p); await sleep(400); await settle(p);
    const el = () => p.evaluate(() => { const a = HomeGame.test.av(); return { url: a.au.url, paused: a.au.paused, unlocked: a.au.unlocked, id: a.mu && a.mu.id }; });
    const comp = await p.evaluate(() => { const r = document.querySelector('.hm-dz-item[data-av="computer"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .5]; });
    await p.mouse.click(comp[0], comp[1]);
    await p.waitForFunction(() => !!document.querySelector('[data-song="f_aty"]'), null, { timeout: 10000 }).catch(() => {});
    await sleep(1200);   // long enough for the unlock clip to have played, or failed
    const u0 = await el();
    ok(u0.unlocked, `iPad: the first tap unlocks the sound and it stays unlocked (${JSON.stringify(u0)})`);
    const row = await p.evaluate(() => { const r = document.querySelector('[data-song="f_aty"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.click(row[0], row[1]); await sleep(1500);
    const u1 = await el();
    ok(u1.id === 'f_aty' && /Thousand/.test(u1.url) && u1.paused === false && u1.unlocked, `iPad: a song tapped in the list plays (${JSON.stringify(u1)})`);
    await p.evaluate(() => { const a = HomeGame.test.av(); HomeGame.test.hear({ t: 'mu', mu: { id: 'f_hbd', at: Date.now(), on: true, pos: 0, mode: 'list', rev: (a.mu.rev || 0) + 5, by: 'char2' } }); });
    await p.waitForFunction(() => /birthday/.test(HomeGame.test.av().au.url), null, { timeout: 4000 }).catch(() => {});
    await sleep(800);
    const u2 = await el();
    ok(u2.id === 'f_hbd' && /birthday/.test(u2.url) && u2.paused === false, `iPad: the song YY picks on her phone plays on this one too, with no tap here (${JSON.stringify(u2)})`);
    // iOS mutes Web Audio in silent mode unless the page asks for media playback: asked only while the music plays
    const sess = () => p.evaluate(() => (navigator.audioSession ? navigator.audioSession.type : 'n/a'));
    const s1 = await sess();
    await p.click('.hm-av-mon [data-a="av-pp"]'); await sleep(400);
    const s2 = await sess();
    ok((s1 === 'playback' && s2 === 'auto') || (s1 === 'n/a' && s2 === 'n/a'), `iPad: media playback asked for while the music plays (${s1}), handed back on pause (${s2})`);
    // ＋ 加一首 on an iPad: the file input is in the page while the picker is open, and a song whose <audio> never loads
    // its length (an iPad may hold back what no tap started) is measured through Web Audio instead
    await p.route('**/__hang.m4a', () => {});   // never answers
    await p.evaluate(() => { const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => (b instanceof File ? location.origin + '/__hang.m4a' : o(b)); });
    const fcP = p.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
    await p.click('[data-a="av-add"]');
    const inPage = await p.evaluate(() => !!document.querySelector('.hm-root .hm-av-pick'));
    const fc = await fcP; if (fc) await fc.setFiles(path.join(__dirname, '..', 'happy-birthday-musicbox.m4a'));
    await p.waitForFunction(() => !!document.querySelector('.hm-av-upf'), null, { timeout: 9000 }).catch(() => {});
    const up = await p.evaluate(() => { const f = document.querySelector('.hm-av-upf'); return { form: f ? f.textContent.replace(/\s+/g, ' ').trim() : '', left: document.querySelectorAll('.hm-av-pick').length }; });
    ok(inPage && /0:56/.test(up.form) && up.left === 0, `iPad: ＋ 加一首's file input waits in the page, and with no metadata the length comes from Web Audio (${JSON.stringify(up)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  }

  if (want(16)) {
  console.log('\n16. 一起看 in a small window · the house\'s own furniture · 跳舞 together (asked 2026-11-30)');
  const AV16 = ['hm_lv2', 'hm_lv3', 'hm_d_speaker', 'hm_d_computer'];
  const save16 = (pos = { x: 70, y: 90.4, f: 0 }, deco = { hm_d_computer: [70, 81.2, 0], hm_d_speaker: [88, 81, 0] }) => ({ data: { v: 1, pots: [], picked: 0, album: {}, log: [], pos: { char1: pos }, deco }, rev: 1 });
  // a stand-in for YouTube's script that makes a real frame (so a reload, or anything over it, would show)
  const YT_STUB = `window.YT={Player:function(el,o){var f=document.createElement('iframe');f.src='about:blank';f.setAttribute('allow','autoplay');window.__ytLoads=window.__ytLoads||0;f.addEventListener('load',function(){window.__ytLoads++;});el.replaceWith(f);this.f=f;this.o=o;this.v=o.videoId;this.t=0;this.st=-1;window.__ytMade=(window.__ytMade||0)+1;window.__ytP=this;setTimeout(function(){o.events&&o.events.onReady&&o.events.onReady({});},40);},PlayerState:{}};YT.Player.prototype={getVideoData:function(){return{video_id:this.v,title:'测试视频 · 一起看'};},getDuration:function(){return 200;},getPlayerState:function(){return this.st;},getCurrentTime:function(){return this.t;},seekTo:function(t){this.t=t;},playVideo:function(){this.st=1;},pauseVideo:function(){this.st=2;},loadVideoById:function(o){this.v=o.videoId;this.t=o.startSeconds||0;},destroy:function(){this.f.remove();}};setTimeout(function(){window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady();},10);`;
  const stubYT = async (p) => {
    await p.route(/youtube\.com\/iframe_api/, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: YT_STUB }));
    // the video's pictures (its cover and three moments), 320 wide like YouTube's
    await p.route(/i\.ytimg\.com/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#486"/></svg>' }));
  };
  // the app's own song, playing (headless Chrome may not play it for real): pause / play just flip it
  const bgStub = (p) => p.evaluate(() => { const bg = document.getElementById('bg-audio'); window.__bgPaused = false; Object.defineProperty(bg, 'paused', { get: () => window.__bgPaused, configurable: true }); bg.pause = () => { window.__bgPaused = true; }; bg.play = () => { window.__bgPaused = false; return Promise.resolve(); }; });
  const goVideo = async (p) => {
    await p.evaluate(() => HomeGame.test.avOpen('watch')); await sleep(300);
    await p.fill('.hm-av-pane [data-r2="tvurl"]', 'https://youtu.be/dQw4w9WgXcQ'); await p.click('.hm-av-pane [data-a="tv-go"]');
    await p.waitForFunction(() => !!document.querySelector('.hm-tv-box iframe'), null, { timeout: 8000 }); await sleep(450);
  };
  // what the window is like: where, how big, the frame unchanged, nothing over it, clear of the house's buttons
  const winCheck = (p) => p.evaluate(() => {
    const w = HomeGame.test.tvWin(), f = document.querySelector('.hm-tv-box iframe'); if (!w || !f) return { w };
    const b = f.getBoundingClientRect();
    const pts = [[.5, .5], [.06, .08], [.94, .08], [.06, .92], [.94, .92]].map(([u, v]) => document.elementFromPoint(b.left + b.width * u, b.top + b.height * v) === f);
    const over = (sel) => [...document.querySelectorAll(sel)].filter(e => !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden').some(e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !(r.right <= w.x + 1 || r.left >= w.x + w.w - 1 || r.bottom <= w.y + 1 || r.top >= w.y + w.h - 1); });
    const what = [...document.querySelectorAll('.hm-ctl .hm-act:not([hidden]), .hm-joy, .hm-todo')].filter(e => !e.hidden && e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return (e.dataset.r || e.className.split(' ')[0]) + ':' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','); });
    return { w, same: f === window.__ytEl, loads: window.__ytLoads, made: window.__ytMade, pts, overTop: over('.hm-top, .hm-menu'), overCtl: over('.hm-ctl .hm-act:not([hidden]), .hm-joy, .hm-todo'), what, vw: innerWidth, vh: innerHeight };
  });
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: AV16, save: save16(), entries: POINTS(3000) }) });
    await stubYT(p); await enter(p); await sleep(400); await bgStub(p);
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(300);
    const q0 = await p.evaluate(() => ({ q: HomeGame.test.quiet(), bg: window.__bgPaused }));
    ok(q0.q.includes('mu') && q0.bg === true, `the house's music plays and the app's own song waits for it (${JSON.stringify(q0)})`);
    await goVideo(p);
    const d1 = await p.evaluate(() => {
      const w = HomeGame.test.tvWin(), s = document.querySelector('.hm-av-vid').getBoundingClientRect(), f = document.querySelector('.hm-tv-box iframe');
      window.__ytEl = f; window.__loads0 = window.__ytLoads;
      return { w, s: [s.left, s.top, s.width, s.height].map(Math.round), hit: document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2) === f, q: HomeGame.test.quiet(), bg: window.__bgPaused, mu: HomeGame.test.av().mu };
    });
    ok(d1.w && d1.w.mode === 'dock' && Math.abs(d1.w.bx - d1.s[0]) < 1.5 && Math.abs(d1.w.by - d1.s[1]) < 1.5 && Math.abs(d1.w.bw - d1.s[2]) < 1.5 && Math.abs(d1.w.bh - d1.s[3]) < 1.5 && d1.hit, `on 📺 the player sits exactly over the screen's video space, nothing in front of it (${JSON.stringify({ box: d1.w && [d1.w.bx, d1.w.by, d1.w.bw, d1.w.bh].map(Math.round), slot: d1.s, hit: d1.hit })})`);
    ok(d1.mu && !d1.mu.on && d1.q.includes('tv') && !d1.q.includes('mu') && d1.bg === true, `the video stops the house's music, and the app's own song still waits — the music stopping no longer hands it back (${JSON.stringify({ q: d1.q, bg: d1.bg })})`);
    await p.click('.hm-av-x'); await sleep(400);
    let m = await winCheck(p);
    ok(m.w && m.w.mode === 'mini' && m.same && m.made === 1 && m.loads === (await p.evaluate(() => window.__loads0)), `✕ on the screen: the video goes on in a small window — the same player, never loaded again (${JSON.stringify({ mode: m.w && m.w.mode, same: m.same, made: m.made, loads: m.loads })})`);
    ok(m.w.bw >= 200 && m.w.bh >= 200 && m.pts.every(Boolean), `…at least 200 × 200 (${Math.round(m.w.bw)}×${Math.round(m.w.bh)}) with nothing in front of it, middle or corners (${m.pts.join(',')})`);
    ok(!m.overTop && !m.overCtl && m.w.x >= 0 && m.w.x + m.w.w <= m.vw && m.w.y + m.w.h <= m.vh, `…clear of the buttons at the top and the bottom, on the screen (${JSON.stringify({ top: m.overTop, ctl: m.overCtl, at: [m.w.x, m.w.y, m.w.w, m.w.h].map(Math.round) })})`);
    const r1 = await p.evaluate(() => ({ scr: document.querySelector('.hm-dz-item[data-av="computer"] .hm-av-scr').dataset.k, now: !document.querySelector('.hm-av-now').hidden, q: HomeGame.test.quiet(), bg: window.__bgPaused, title: HomeGame.test.tvWin().title }));
    ok(/^video/.test(r1.scr) && !r1.now && r1.q.includes('tv') && r1.bg === true && r1.title, `the room's computer shows the video, the bar under the menus steps aside for the window (「${r1.title}」), the app's song still waits`);
    // the room's computer while it plays (asked 2026-11-30: 「for the monitor can move also while the video is playing」): the
    // video's own frames take turns with a slow zoom, a red dot, how far along it is; paused by YY, it shows ⏸
    await p.waitForFunction(() => document.querySelectorAll('.hm-dz-item[data-av="computer"] .hm-av-fr').length === 4, null, { timeout: 8000 }).catch(() => {});
    await sleep(600);
    const mon = await p.evaluate(() => { const g = document.querySelector('.hm-dz-item[data-av="computer"] .hm-av-scr'), fr = g.querySelectorAll('.hm-av-fr'), bar = g.querySelector('.hm-av-prog'); return { k: g.dataset.k.slice(0, 5), n: fr.length, run: !!g.querySelector('.hm-av-run'), anim: fr[0] ? getComputedStyle(fr[0]).animationName : '', dot: !!g.querySelector('.hm-av-live'), p: bar ? bar.style.getPropertyValue('--p') : null }; });
    ok(mon.k === 'video' && mon.n === 4 && mon.run && mon.anim === 'hm-av-fr' && mon.dot && mon.p !== null && mon.p !== '', `the room's computer plays it too: the video's four pictures take turns with a slow zoom, a red dot, how far along (${JSON.stringify(mon)})`);
    const tv0 = await p.evaluate(() => HomeGame.test.av().tv);
    await p.evaluate((tv) => HomeGame.test.hear({ t: 'tv', tv: { ...tv, on: false, t: 30, at: Date.now(), rev: tv.rev + 5, by: 'char2' } }), tv0); await sleep(400);
    const monP = await p.evaluate(() => { const g = document.querySelector('.hm-dz-item[data-av="computer"] .hm-av-scr'); return { k: g.dataset.k.slice(0, 6), n: g.querySelectorAll('.hm-av-fr').length, run: !!g.querySelector('.hm-av-run') }; });
    ok(monP.k === 'vpause' && monP.n === 1 && !monP.run, `YY pauses it: the room's computer holds still on the video with ⏸ (${JSON.stringify(monP)})`);
    await p.evaluate((tv) => HomeGame.test.hear({ t: 'tv', tv: { ...tv, on: true, t: 30, at: Date.now(), rev: tv.rev + 6, by: 'char2' } }), tv0); await sleep(400);
    // a skip on this phone's own player (reported 2026-12-01: 「the video cant skip」): it stays, and goes out for both phones —
    // the sync used to pull it back to the shared second within a quarter of a second. (The page's clock stands still here, so
    // the stand-in player's second only moves when something moves it.)
    const skip = async (to, on) => {
      const tvA = await p.evaluate(() => HomeGame.test.av().tv);
      await p.evaluate(([tv, on]) => HomeGame.test.hear({ t: 'tv', tv: { ...tv, on, t: 30, at: Date.now(), rev: tv.rev + 3, by: 'char2' } }), [tvA, on]);
      await sleep(1500);   // past the quiet moment after following YY
      const rev0 = await p.evaluate(() => HomeGame.test.av().tv.rev);
      await p.evaluate((to) => { window.__ytP.t = to; }, to);   // what the player's bar, a double tap or an arrow key does
      await sleep(700);
      return p.evaluate((rev0) => { const tv = HomeGame.test.av().tv; return { t: +tv.t.toFixed(1), on: tv.on, by: tv.by, newer: tv.rev > rev0, player: +window.__ytP.t.toFixed(1) }; }, rev0);
    };
    const k1 = await skip(150, true), k2 = await skip(12, true), k3 = await skip(170, false);
    ok(k1.player === 150 && k1.t === 150 && k1.on && k1.by === 'char1' && k1.newer, `a skip ahead on this phone's player stays at 150 s, and goes out to the other phone as its own change (${JSON.stringify(k1)})`);
    ok(k2.player === 12 && k2.t === 12 && k2.on, `…a skip back stays too (${JSON.stringify(k2)})`);
    ok(k3.player === 170 && k3.t === 170 && !k3.on, `…and a skip while paused, still paused (${JSON.stringify(k3)})`);
    await p.evaluate(() => { const tv = HomeGame.test.av().tv; HomeGame.test.hear({ t: 'tv', tv: { ...tv, on: true, t: 64, at: Date.now(), rev: tv.rev + 3, by: 'char2' } }); });
    await sleep(600);
    const k4 = await p.evaluate(() => ({ player: +window.__ytP.t.toFixed(1), on: HomeGame.test.av().tv.on, by: HomeGame.test.av().tv.by }));
    ok(k4.player === 64 && k4.on && k4.by === 'char2', `YY skipping on her phone still moves the player on this one (${JSON.stringify(k4)})`);
    await p.click('.hm-mbtn[data-sheet="garden"]'); await sleep(350);
    m = await winCheck(p);
    ok(m.pts.every(Boolean), 'a sheet opened over the house stays under the video window');
    await p.keyboard.press('Escape'); await sleep(250);
    // dragged by its bar to the bottom left, it sits on that corner (and stays there next time)
    const bar = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; });
    await p.mouse.move(bar[0], bar[1]); await p.mouse.down(); await p.mouse.move(bar[0] - 10, bar[1] + 200, { steps: 6 }); await p.mouse.move(40, 700, { steps: 6 }); await p.mouse.up(); await sleep(300);
    m = await winCheck(p);
    const cn = await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('hm_tvp') || 'null')));
    ok(cn === '[0,1]' && Math.abs(m.w.x - m.w.area.x0) < 1.5 && Math.abs(m.w.y + m.w.h - m.w.area.y1) < 1.5 && !m.overCtl && m.pts.every(Boolean), `dragged by its bar, it sits in the bottom-left corner above the buttons (${cn}, ${JSON.stringify({ at: [m.w.x, m.w.y + m.w.h, m.w.area.x0, m.w.area.y1].map(Math.round), ctl: m.overCtl, pts: m.pts })})`);
    // dropped in the middle it stays in the middle (it used to jump to the nearest corner)
    {
      const w0 = (await winCheck(p)).w, bar2 = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; });
      const goTop = w0.area.y0 + (w0.area.y1 - w0.area.y0 - w0.h) / 2;
      await p.mouse.move(bar2[0], bar2[1]); await p.mouse.down(); await p.mouse.move(bar2[0], bar2[1] - 30, { steps: 4 }); await p.mouse.move(bar2[0], bar2[1] + (goTop - w0.y), { steps: 6 }); await p.mouse.up(); await sleep(400);
      const mid = await winCheck(p), fp = await p.evaluate(() => JSON.parse(localStorage.getItem('hm_tvp') || 'null'));
      ok(Math.abs(mid.w.y - goTop) < 3 && fp && fp[1] > .3 && fp[1] < .7 && mid.pts.every(Boolean) && !mid.overCtl, `dropped half way down, it stays there (${Math.round(mid.w.y)} for ${Math.round(goTop)}, kept as ${JSON.stringify(fp)})`);
      await p.mouse.move(bar2[0], bar2[1] + (goTop - w0.y)); await p.mouse.down(); await p.mouse.move(bar2[0], bar2[1] + (goTop - w0.y) - 30, { steps: 4 }); await p.mouse.move(40, 700, { steps: 6 }); await p.mouse.up(); await sleep(300);
    }
    // ⤢ back to the big screen; another tab keeps the video going, above the screen at its bottom, clear of the tabs
    await p.click('.hm-tv [data-a="tv-big"]'); await sleep(450);
    m = await winCheck(p);
    ok(m.w.mode === 'dock' && m.same, '⤢ puts it back on the big screen, the same player');
    await p.click('.hm-av-tab[data-avtab="photo"]'); await sleep(450);
    m = await winCheck(p);
    const tabs = await p.evaluate(() => { const r = document.querySelector('.hm-av-tabs').getBoundingClientRect(), w = HomeGame.test.tvWin(); return r.bottom <= w.y || r.top >= w.y + w.h; });
    ok(m.w.mode === 'mini' && m.same && m.pts.every(Boolean) && tabs, `on 🖼️ 相册 the video goes on in its window over the screen, clear of the tabs (${JSON.stringify({ mode: m.w.mode, tabs })})`);
    await p.click('.hm-av-tab[data-avtab="watch"]'); await sleep(400);
    ok((await winCheck(p)).w.mode === 'dock', 'back on 📺 it is over the screen again');
    await p.click('.hm-av-x'); await sleep(300);
    // ⇲ (asked 2026-11-30: 「can make the video pop adjust the size?」): a tap goes to the next size, a drag sets any size,
    // never under YouTube's 200, remembered on this phone
    const sz0 = (await winCheck(p)).w;
    await p.click('.hm-tv-sz'); await sleep(300);
    const sz1 = (await winCheck(p)).w;
    await p.click('.hm-tv-sz'); await sleep(300);
    const sz2 = await winCheck(p);
    ok(sz1.bw !== sz0.bw && sz2.w.bw >= 200 && sz2.w.bh >= 200 && sz2.pts.every(Boolean), `⇲ tapped: the window changes size (${Math.round(sz0.bw)} → ${Math.round(sz1.bw)} → ${Math.round(sz2.w.bw)} wide), never under 200 × 200, nothing over it`);
    const gb = await p.evaluate(() => { const r = document.querySelector('.hm-tv-sz').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const before = (await winCheck(p)).w.bw;
    // it grows away from the corner it sits in: from the left corners to the right, from the right corners to the left
    const sx = (await p.evaluate(() => (JSON.parse(localStorage.getItem('hm_tvp') || '[0,0]'))[0])) < .5 ? 1 : -1;
    await p.mouse.move(gb[0], gb[1]); await p.mouse.down(); await p.mouse.move(gb[0] + sx * 40, gb[1], { steps: 5 }); await p.mouse.move(gb[0] + sx * 600, gb[1], { steps: 5 }); await p.mouse.up(); await sleep(300);
    const big = await winCheck(p);
    const gb2 = await p.evaluate(() => { const r = document.querySelector('.hm-tv-sz').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.move(gb2[0], gb2[1]); await p.mouse.down(); await p.mouse.move(gb2[0] - sx * 40, gb2[1], { steps: 5 }); await p.mouse.move(gb2[0] - sx * 600, gb2[1], { steps: 5 }); await p.mouse.up(); await sleep(300);
    const small = await winCheck(p), kept = await p.evaluate(() => JSON.parse(localStorage.getItem('hm_tvw') || '0'));
    ok(big.w.bw >= before && big.w.x >= 0 && big.w.x + big.w.w <= big.vw + .5 && small.w.bw >= 200 && small.w.bh >= 200 && small.w.bw < big.w.bw && Math.abs(kept - small.w.bw) < 2 && small.pts.every(Boolean), `⇲ dragged: as big as the free space allows (${Math.round(big.w.bw)}), as small as YouTube allows (${Math.round(small.w.bw)}×${Math.round(small.w.bh)}), and this phone remembers it (${kept})`);
    // your partner's ❤️ floats off the top of the window, not over the video
    await p.evaluate(() => HomeGame.test.hear({ t: 'rx', e: '❤️' })); await sleep(160);
    const rx = await p.evaluate(() => { const s = document.querySelector('.hm-tv-rx span'), b = document.querySelector('.hm-tv-box').getBoundingClientRect(); if (!s) return null; const r = s.getBoundingClientRect(); return { above: r.bottom <= b.top + 1, t: s.textContent }; });
    ok(rx && rx.above && rx.t === '❤️', `your partner's ❤️ floats off the top of the window, not over the video (${JSON.stringify(rx)})`);
    // ✕ on the window, your partner home: they watch on, you stop; the app's song comes back
    await p.click('.hm-tv [data-a="tv-stop"]'); await sleep(300);
    let a = await p.evaluate(() => ({ win: HomeGame.test.tvWin(), yt: HomeGame.test.yt(), on: HomeGame.test.av().tv && HomeGame.test.av().tv.on, q: HomeGame.test.quiet(), bg: window.__bgPaused }));
    ok(!a.win && !a.yt && a.on && !a.q.length && a.bg === false, `✕ on the window: you stop watching (your partner, home, watches on) and the app's own song comes back (${JSON.stringify(a)})`);
    // nobody home: ✕ leaves the video waiting where you stopped it
    await p.evaluate(() => HomeGame.test.hear({ t: 'bye' })); await sleep(150);
    await p.evaluate(() => HomeGame.test.avOpen('watch')); await p.waitForFunction(() => !!document.querySelector('.hm-tv-box iframe'), null, { timeout: 8000 }); await sleep(300);
    await p.click('.hm-av-x'); await sleep(250);
    await p.click('.hm-tv [data-a="tv-stop"]'); await sleep(250);
    a = await p.evaluate(() => ({ yt: HomeGame.test.yt(), on: HomeGame.test.av().tv && HomeGame.test.av().tv.on }));
    ok(!a.yt && a.on === false, `with nobody home, ✕ leaves the video paused where you stopped (${JSON.stringify(a)})`);
    // ✕ on the playing video in 我们的片单 (asked 2026-11-30: 「need to remove the link when dw to see ady」): it stops, for both
    // phones (the 'tv' message says it is gone), and a 「playing」 from the player can't bring it back into the list
    await p.evaluate(() => HomeGame.test.avOpen('watch')); await p.waitForFunction(() => !!document.querySelector('.hm-tv-box iframe'), null, { timeout: 8000 }); await sleep(300);
    await p.evaluate(() => HomeGame.test.act({ t: 'tvadd', v: 'dQw4w9WgXcQ', n: '测试视频', at: Date.now() })); await sleep(300);
    await p.evaluate(() => HomeGame.test.avOpen('watch')); await sleep(300);
    const delBtn = await p.$('.hm-av-list [data-tvdel="dQw4w9WgXcQ"]');
    ok(!!delBtn, 'the playing video has its ✕ in 我们的片单');
    if (delBtn) await delBtn.click();
    await sleep(500);
    const gone = await p.evaluate(() => ({ yt: HomeGame.test.yt(), tv: HomeGame.test.av().tv, list: (HomeGame.test.state().view.tv || []).map((q) => q.v), empty: !!document.querySelector('.hm-av-pane .hm-av-empty') }));
    ok(!gone.yt && gone.tv && gone.tv.gone && !gone.tv.on && !gone.list.includes('dQw4w9WgXcQ') && gone.empty, `✕ on it: the video stops (for both — it goes out as 「gone」), leaves the list, the screen waits for a link (${JSON.stringify({ yt: gone.yt, gone: gone.tv && gone.tv.gone, list: gone.list })})`);
    await p.evaluate(() => HomeGame.test.hear({ t: 'tv', tv: { v: 'dQw4w9WgXcQ', n: '测试视频', t: 0, at: Date.now(), on: true, rev: 1, by: 'char2' } })); await sleep(300);
    ok(!(await p.evaluate(() => HomeGame.test.yt())) && (await p.evaluate(() => !!HomeGame.test.av().tv.gone)), 'an older message from the other phone saying it plays does not bring it back');
    await p.evaluate(() => HomeGame.test.avClose()); await sleep(200);
    // the computer put away: its video goes with it
    await goVideo(p);
    await p.click('.hm-av-x'); await sleep(250);
    await p.evaluate(() => HomeGame.test.act({ t: 'stow', k: 'hm_d_computer' })); await sleep(400);
    a = await p.evaluate(() => ({ yt: HomeGame.test.yt(), win: HomeGame.test.tvWin(), q: HomeGame.test.quiet() }));
    ok(!a.yt && !a.win && !a.q.length, `the computer put away: its video goes too (${JSON.stringify(a)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // any edge or corner sizes the window (asked 2026-12-01: 「can make it more flexible to adjust the size?」) — on a laptop
  // and on an iPad held either way: the side across stays put, 16:9, between 200 and the free space; the grips are in the
  // frame and just outside it, never over the player; a double click on the bar is 最大 and back
  for (const [w, h, theme] of [[1280, 800, 'light'], [820, 1180, 'dark']]) {
    const { p, ctx, errs } = await open(browser, { w, h, theme, data: seed({ owned: AV16, save: save16(), entries: POINTS(3000) }) });
    await stubYT(p); await enter(p); await sleep(400);
    await goVideo(p); await p.click('.hm-av-x'); await sleep(400);
    const tag = `${w}×${h}`;
    const grips = () => p.evaluate(() => { const b = document.querySelector('.hm-tv-box').getBoundingClientRect(); return [...document.querySelectorAll('.hm-tv-rs')].map(g => { const r = g.getBoundingClientRect(); return { c: g.dataset.c, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, shown: getComputedStyle(g).display !== 'none', over: r.width > 0 && !(r.right <= b.left + .5 || r.left >= b.right - .5 || r.bottom <= b.top + .5 || r.top >= b.bottom - .5) }; }); });
    const pull = async (c, dx, dy) => { const g = (await grips()).find(q => q.c === c); await p.mouse.move(g.x, g.y); await p.mouse.down(); await p.mouse.move(g.x + dx / 3, g.y + dy / 3, { steps: 3 }); await p.mouse.move(g.x + dx, g.y + dy, { steps: 6 }); await p.mouse.up(); await sleep(300); return winCheck(p); };
    let G0 = await grips(), m = await winCheck(p);
    ok(G0.length === 8 && G0.every(g => g.shown && !g.over && g.w >= 9 && g.h >= 9) && m.pts.every(Boolean), `${tag}: eight grips round the window, none over the player (${G0.filter(g => g.over || !g.shown).map(g => g.c).join(',') || 'all clear'})`);
    await p.screenshot({ path: `${SHOTS}/hm_tvwin_${w}x${h}_${theme}.png`, clip: { x: Math.max(0, m.w.x - 30), y: Math.max(0, m.w.y - 30), width: Math.min(w - Math.max(0, m.w.x - 30), m.w.w + 60), height: m.w.h + 60 } });
    // put it in the middle first, so it can grow every way
    const bar = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; });
    const cx = (m.w.area.x0 + m.w.area.x1) / 2 - m.w.w / 2, cy = (m.w.area.y0 + m.w.area.y1) / 2 - m.w.h / 2;
    await p.mouse.move(bar[0], bar[1]); await p.mouse.down(); await p.mouse.move(bar[0] + 10, bar[1] + 10, { steps: 2 }); await p.mouse.move(bar[0] + cx - m.w.x, bar[1] + cy - m.w.y, { steps: 6 }); await p.mouse.up(); await sleep(300);
    const s0 = await winCheck(p);
    // the bottom-right corner, out: grows right and down, the top-left stays
    const s1 = await pull('br', 120, 40);
    ok(s1.w.bw > s0.w.bw + 100 && Math.abs(s1.w.x - s0.w.x) < 1.5 && Math.abs(s1.w.y - s0.w.y) < 1.5 && Math.abs(s1.w.bh - s1.w.bw * 9 / 16) < 1.5 && s1.pts.every(Boolean), `${tag}: the bottom-right corner pulled out: ${Math.round(s0.w.bw)} → ${Math.round(s1.w.bw)} wide, the top-left corner stays, 16:9, nothing over it`);
    // the top-left corner, out: grows up and left, the bottom-right stays
    const s2 = await pull('tl', -80, -60);
    ok(s2.w.bw > s1.w.bw + 60 && Math.abs((s2.w.x + s2.w.w) - (s1.w.x + s1.w.w)) < 1.5 && Math.abs((s2.w.y + s2.w.h) - (s1.w.y + s1.w.h)) < 1.5, `${tag}: the top-left corner pulled out: ${Math.round(s2.w.bw)} wide, the bottom-right corner stays`);
    // the left edge, in: narrower, the right edge and the top stay
    const s3 = await pull('l', 150, 0);
    ok(s3.w.bw < s2.w.bw - 120 && Math.abs((s3.w.x + s3.w.w) - (s2.w.x + s2.w.w)) < 1.5 && Math.abs(s3.w.y - s2.w.y) < 1.5, `${tag}: the left edge pushed in: ${Math.round(s3.w.bw)} wide, the right edge and the top stay`);
    // the bottom edge, out: bigger, the top and the left stay
    const s4 = await pull('b', 0, 60);
    ok(s4.w.bh > s3.w.bh + 20 && (s4.w.bh > s3.w.bh + 40 || Math.abs(s4.w.x + s4.w.w - s4.w.area.x1) < 2) && Math.abs(s4.w.x - s3.w.x) < 1.5 && Math.abs(s4.w.y - s3.w.y) < 1.5, `${tag}: the bottom edge pulled down: ${Math.round(s3.w.bw)}×${Math.round(s3.w.bh)} → ${Math.round(s4.w.bw)}×${Math.round(s4.w.bh)} (as far as the free space to its right allows), the top-left stays`);
    // as small as YouTube allows, as big as the free space allows
    const s5 = await pull('tr', -2000, 2000);
    ok(Math.round(s5.w.bw) === 200 && Math.round(s5.w.bh) === 200 && s5.pts.every(Boolean), `${tag}: never under 200 × 200 (${Math.round(s5.w.bw)}×${Math.round(s5.w.bh)})`);
    const s6 = await pull('tr', 3000, -3000);
    const A6 = s6.w.area;
    ok(s6.w.y >= A6.y0 - .5 && s6.w.x + s6.w.w <= A6.x1 + .5 && (Math.abs(s6.w.y - A6.y0) < 2 || Math.abs(s6.w.x + s6.w.w - A6.x1) < 2) && !s6.overTop && !s6.overCtl && s6.pts.every(Boolean), `${tag}: pulled past the edge it stops at the free space (${Math.round(s6.w.bw)}×${Math.round(s6.w.bh)}), clear of the buttons`);
    const kept = await p.evaluate(() => [JSON.parse(localStorage.getItem('hm_tvw') || '0'), JSON.parse(localStorage.getItem('hm_tvp') || 'null')]);
    ok(Math.abs(kept[0] - s6.w.bw) < 2 && Array.isArray(kept[1]), `${tag}: this device keeps the size (${kept[0]}) and where it is (${JSON.stringify(kept[1])})`);
    // a double click on the bar: 最大, and again: back
    const b2 = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; });
    await pull('tr', -2000, 2000);
    const before = (await winCheck(p)).w;
    const b3 = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; });
    await p.mouse.dblclick(b3[0], b3[1]); await sleep(350);
    const mx = await winCheck(p);
    const b4 = await p.evaluate(() => { const r = document.querySelector('.hm-tv-bar').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; });
    await p.mouse.dblclick(b4[0], b4[1]); await sleep(350);
    const back = (await winCheck(p)).w;
    const fit = mx.w.area, roomW = fit.x1 - fit.x0, roomH = fit.y1 - fit.y0;
    ok(mx.w.bw > before.bw + 150 && (mx.w.w >= roomW - 2 || mx.w.h >= roomH - 2) && mx.pts.every(Boolean) && !mx.overTop && !mx.overCtl && Math.abs(back.bw - before.bw) < 2, `${tag}: a double click on the bar makes it as big as the free space (${Math.round(mx.w.bw)}×${Math.round(mx.w.bh)}), another puts it back (${Math.round(back.bw)})`);
    void b2;
    // the ⇲ button now has a 最大 step too
    await p.click('.hm-tv-sz'); await sleep(250); await p.click('.hm-tv-sz'); await sleep(250); await p.click('.hm-tv-sz'); await sleep(250);
    const st = (await winCheck(p)).w;
    ok(st.w >= roomW - 2 || st.h >= roomH - 2, `${tag}: ⇲ tapped 小 → 中 → 大 → 最大 (${Math.round(st.bw)}×${Math.round(st.bh)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  // the window on every screen: in the house's free space, ≥ 200 × 200, nothing over it, clear of the buttons
  for (const [w, h, theme, reduced] of [[360, 740, 'light'], [430, 932, 'dark'], [844, 390, 'light'], [1280, 800, 'dark', true]]) {
    const { p, ctx, errs } = await open(browser, { w, h, theme, reduced, data: seed({ owned: AV16, save: save16(), entries: POINTS(3000) }) });
    await stubYT(p); await enter(p); await sleep(400);
    await goVideo(p); await p.click('.hm-av-x'); await sleep(400);
    const m = await winCheck(p);
    if (m.w) await p.screenshot({ path: `${SHOTS}/hm_tvwin_${w}x${h}_${theme}.png` });
    ok(m.w && m.w.mode === 'mini' && m.w.bw >= 200 && m.w.bh >= 200 && m.pts.every(Boolean) && !m.overTop && !m.overCtl && m.w.x >= 0 && m.w.x + m.w.w <= m.vw + .5 && m.w.y + m.w.h <= m.vh + .5,
      `${w}×${h} ${theme}${reduced ? ' reduced motion' : ''}: the window ${Math.round(m.w && m.w.bw)}×${Math.round(m.w && m.w.bh)}${m.w && m.w.side ? ' (buttons at its side)' : ''}, in the free space, clear of the buttons, nothing over it (${JSON.stringify({ at: m.w && [m.w.x, m.w.y, m.w.w, m.w.h].map(Math.round), top: m.overTop, ctl: m.overCtl, pts: m.pts })})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }

  // ── the house's own furniture: in 🎨 布置, moved and put back; a place to stand never inside it or behind it; the sofa by a tap
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: ['hm_lv2', 'hm_lv3'], save: save16({ x: 59, y: 87, f: 0 }, {}), entries: POINTS(3000) }) });
    await enter(p); await sleep(600);
    const s0 = await st(p);
    ok(!(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [s0.cs.x, s0.cs.y])) && !(Math.abs(s0.cs.x - 59) < .1 && Math.abs(s0.cs.y - 87) < .1), `a place saved between the sofa and the 茶几 steps out to the nearest free spot on opening (${s0.cs.x.toFixed(1)}, ${s0.cs.y.toFixed(1)})`);
    const gap = await p.evaluate(() => { const T = HomeGame.test, d = T.dz(), so = d.find(q => q.id === 'hm_b_sofa2'), ta = d.find(q => q.id === 'hm_b_ctable'); let free = 0, n = 0; for (let x = ta.x - 4; x <= ta.x + 4; x += .5) for (let y = so.y + .8; y < ta.y; y += .3) { n++; if (!T.blocked(x, y, 0)) free++; } return { free, n, so, ta }; });
    ok(gap.n > 20 && gap.free === 0, `nowhere to stand between the sofa and the 茶几 (${gap.free} free of ${gap.n} spots)`);
    const walk = await p.evaluate(() => { const T = HomeGame.test, g = T.geo(), B = g.band[0]; let rows = 0; for (let y = B[0]; y <= B[1] + 1e-6; y += .35) { let ok = true; for (let x = 42; x <= 90; x += .5) if (T.blocked(x, y, 0)) { ok = false; break; } if (ok) rows++; } return rows; });
    ok(walk >= 3, `the front of the 客厅 stays a clear way from one side to the other (${walk} clear rows)`);
    // a tap on the 茶几 (where it stands in front of the sofa): up to it, in front of it — not onto it, and not a seat on the sofa
    await settle(p);
    const tb = await p.evaluate(() => { const r = document.querySelector('.hm-dz-item[data-dz="hm_b_ctable"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .72]; });
    await p.mouse.click(tb[0], tb[1]); await idle(p); await sleep(300);
    let s1 = await st(p);
    ok(s1.cs.sit < 0 && !(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [s1.cs.x, s1.cs.y])) && Math.abs(s1.cs.x - gap.ta.x) > 5, `a tap on the 茶几 walks you up beside it — not onto it, and not right in front where you'd hide it (${s1.cs.x.toFixed(1)}, ${s1.cs.y.toFixed(1)})`);
    // the sofa where the 茶几 doesn't cover it: a tap sits you down
    const sf = await p.evaluate(() => { const r = document.querySelector('.hm-dz-item[data-dz="hm_b_sofa2"]').getBoundingClientRect(); return [r.left + r.width * .16, r.top + r.height * .5]; });
    await p.mouse.click(sf[0], sf[1]); await idle(p); await sleep(700);
    s1 = await st(p);
    ok(s1.cs.sit >= 0, `a tap on the sofa sits you down on it (seat ${s1.cs.sit})`);
    await p.mouse.click(sf[0], sf[1]); await sleep(1200);
    const up = await st(p);
    ok(up.cs.sit < 0 && !(await p.evaluate(([x, y]) => HomeGame.test.blocked(x, y, 0), [up.cs.x, up.cs.y])), `a tap on it again stands you up — and you step out of the sofa, not standing in it or behind the 茶几 (${up.cs.x.toFixed(1)}, ${up.cs.y.toFixed(1)})`);
    // from the door to the far side of the house: every step on a free spot, through the doorways, into the kitchen
    await p.evaluate(() => HomeGame.test.teleport(42, 0, 90.6)); await sleep(150);
    const KT = await p.evaluate(() => HomeGame.test.nearFree(0, 125, 85));
    const rt = await p.evaluate(([x, y]) => { const T = HomeGame.test, r = T.route(x, y, 0), pts = [{ x: 42, y: 90.6 }, ...r]; let bad = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / .2); for (let k = 1; k <= n; k++) { const t = k / n; if (T.blocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0)) bad++; } } const e = r[r.length - 1]; return { bad, end: [e.x, e.y] }; }, KT);
    ok(rt.bad === 0 && Math.abs(rt.end[0] - KT[0]) < .01 && Math.abs(rt.end[1] - KT[1]) < .01, `the door → the kitchen: every step on a free spot (${rt.bad} not), all the way there`);
    // indoor pieces stay off the way along the front
    const wy = await p.evaluate(() => { const T = HomeGame.test, g = T.geo(); return { y: T.dzClamp('hm_b_lamp', 70, 91.2)[1], max: g.band[0][1] - 2.6 }; });
    ok(wy.y <= wy.max + .01, `a piece dragged onto the front of the floor stays behind it (${wy.y.toFixed(1)} ≤ ${wy.max.toFixed(1)})`);
    // 🎨 布置: the 客厅's own furniture is in the tray as 房子自带, can be moved, and goes back with ↶ 放回原处
    await p.evaluate(() => HomeGame.test.arrOpen()); await sleep(400);
    await p.click('.hm-dz-tab[data-dz-tab="room"]'); await sleep(250);
    const cards = await p.evaluate(() => [...document.querySelectorAll('.hm-dz-card[data-dz-card]')].map(c => c.textContent));
    ok(['双人沙发', '茶几', '电视柜', '落地灯'].every(n => cards.some(c => c.includes(n) && c.includes('房子自带'))), `屋里 lists the house's own furniture as 房子自带: ${cards.slice(0, 6).join(' / ')}`);
    const home = gap.ta;
    await p.evaluate(() => HomeGame.test.act({ t: 'place', k: 'hm_b_ctable', x: 75, y: 87.4, fl: 0 })); await sleep(400);
    let tq = await p.evaluate(() => ({ d: HomeGame.test.dz().find(q => q.id === 'hm_b_ctable'), deco: HomeGame.test.state().view.deco.hm_b_ctable }));
    ok(tq.d.placed && Math.abs(tq.d.x - 75) < .01 && tq.deco && tq.deco[0] === 75, `the 茶几 moves, and the house keeps where (${JSON.stringify(tq.deco)})`);
    await p.evaluate(() => HomeGame.test.arrPick('hm_b_ctable')); await sleep(300);
    const tool = await p.evaluate(() => [...document.querySelectorAll('.hm-dz-sel .hm-dz-tool button')].map(b => b.textContent));
    ok(tool.includes('↶ 放回原处') && !tool.some(t => /收起/.test(t)), `selected, it offers 「${tool.join(' / ')}」 — a piece of the house is never put away`);
    await p.click('.hm-dz-sel [data-a="arr-stow"]'); await sleep(400);
    tq = await p.evaluate(() => ({ d: HomeGame.test.dz().find(q => q.id === 'hm_b_ctable'), deco: HomeGame.test.state().view.deco.hm_b_ctable }));
    ok(!tq.deco && Math.abs(tq.d.x - home.x) < .01 && Math.abs(tq.d.y - home.y) < .01, `↶ 放回原处 takes it back where the house had it (${tq.d.x}, ${tq.d.y})`);
    // the sofa moved: its seats go with it, and sitting works there
    await p.evaluate(() => HomeGame.test.act({ t: 'place', k: 'hm_b_sofa2', x: 70, y: 84.4, fl: 0 })); await sleep(400);
    await p.click('[data-a="arr-done"]'); await sleep(400);
    const seats = await p.evaluate(() => HomeGame.test.seatsNow());
    ok(seats.filter(q => q.bed == null && Math.abs(q.y - 84.75) < .05).length === 2 && seats.slice(0, 2).every(q => Math.abs(q.x - 70) < 6 && Math.abs(q.y - 84.75) < .05),   // (the bed's two spots come after the sofa's since T1)
       `the sofa moved to x 70: its two seats went with it (${seats.map(q => q.x.toFixed(1)).join(', ')})`);
    await p.keyboard.press('k'); await idle(p); await sleep(700);
    s1 = await st(p);
    ok(s1.cs.sit >= 0 && Math.abs(s1.cs.x - seats[s1.cs.sit].x) < .6, `K sits you on it where it stands now (x ${s1.cs.x.toFixed(1)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }

  // ── 💃 跳舞: the two of you and 呆呆, until someone walks, sits, stops, or the music does — the same on both phones
  {
    const { p, ctx, errs } = await open(browser, { data: seed({ owned: AV16, save: save16({ x: 70, y: 90.4, f: 0 }), entries: POINTS(3000) }) });
    await enter(p); await sleep(400);
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(300);
    const me = await st(p);
    await p.evaluate(([x, y]) => HomeGame.test.fakePeer(x - 6, y, 0), [me.cs.x, me.cs.y]); await sleep(200);
    const dancers = () => p.evaluate(() => ({ on: HomeGame.test.dance(), ch: [...document.querySelectorAll('.hm-ch')].map(el => ({ k: el.dataset.k, d: el.classList.contains('hm-dance'), sit: el.classList.contains('hm-sit'), a: getComputedStyle(el.querySelector('.hm-bd')).animationName })), pet: (() => { const e = document.querySelector('.hm-pet'), s = e && e.querySelector('.hm-pin>svg'); return e ? { d: e.classList.contains('hm-pdance'), a: s ? getComputedStyle(s).animationName : '' } : null; })() }));
    // YY sits down on the sofa first
    await p.evaluate(() => HomeGame.test.hear({ t: 'sit', s: 1 }));
    await p.waitForFunction(() => HomeGame.test.state().yy.sit >= 0, null, { timeout: 9000 }).catch(() => {});
    ok((await st(p)).yy.sit >= 0, 'YY sits down on the sofa');
    await p.evaluate(() => HomeGame.test.teleport(63.4, 0, 89.8)); await sleep(200);   // next to her (in front of the 茶几)
    ok((await st(p)).near, 'you stand next to her');
    await p.evaluate(() => HomeGame.test.interact('dance'));
    await p.waitForFunction(() => HomeGame.test.dance(), null, { timeout: 9000 }).catch(() => {}); await sleep(300);
    let D = await dancers();
    ok(D.on && D.ch.every(c => c.d && !c.sit && c.a === 'hm-av-dance'), `💃 with YY on the sofa: YY stands up and you both dance (${JSON.stringify(D.ch)})`);
    ok(D.pet && D.pet.d && D.pet.a === 'hm-pdance', `呆呆 dances along (${JSON.stringify(D.pet)})`);
    await sleep(900);
    const yyUp = await p.evaluate(() => { const s = HomeGame.test.state(); return { x: s.yy.x, y: s.yy.y, cx: s.cs.x, cy: s.cs.y, free: !HomeGame.test.blocked(s.yy.x, s.yy.y, 0), dance: HomeGame.test.dance() }; });
    ok(yyUp.free && yyUp.dance, `up from the sofa, YY steps out to dance — not on the 茶几 (${yyUp.x.toFixed(1)}, ${yyUp.y.toFixed(1)})`);
    ok(Math.abs(yyUp.x - yyUp.cx) >= 5.5, `…and not onto CS, who came over to ask: both of you can be seen dancing (YY ${yyUp.x.toFixed(1)},${yyUp.y.toFixed(1)} · CS ${yyUp.cx.toFixed(1)},${yyUp.cy.toFixed(1)})`);
    await sleep(7200);
    D = await dancers();
    ok(D.on && D.ch.every(c => c.d), 'still dancing after 7 seconds — for as long as the song plays (it used to stop after six)');
    await p.click('.hm-act[data-r="hug"]'); await sleep(150);
    const lab = await p.evaluate(() => document.querySelector('.hm-acts [data-act="dance"]').textContent);
    ok(/停下来/.test(lab), `💞 says 「${lab}」 while you dance`);
    await p.click('.hm-acts [data-act="dance"]'); await sleep(250);
    D = await dancers();
    ok(!D.on && D.ch.every(c => !c.d) && D.pet && !D.pet.d, '停下来 stops all three of you');
    // YY asks from her phone: it plays here; she walks off: it stops here too
    let s2 = await st(p);
    await p.evaluate(([x, y]) => HomeGame.test.hear({ t: 'act', k: 'dance', x, y, f: 0 }), [s2.yy.x, s2.yy.y]); await sleep(300);
    ok((await dancers()).ch.every(c => c.d), 'YY asks to dance from her phone: you both dance on this one too');
    await p.evaluate(([x, y]) => HomeGame.test.hear({ t: 'go', x, y, f: 0, tx: x - 8, ty: y, tf: 0 }), [s2.yy.x, s2.yy.y]); await sleep(250);
    ok(!(await dancers()).on, 'YY walks off: the dancing stops here too');
    await sleep(1500);
    // the music stops: so does the dancing; you walk off: so does the dancing
    s2 = await st(p);
    await p.evaluate(([x, y]) => HomeGame.test.hear({ t: 'act', k: 'dance', x, y, f: 0 }), [s2.yy.x, s2.yy.y]); await sleep(250);
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(400);
    ok(!(await dancers()).on, 'the song paused: the dancing stops');
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(300);
    s2 = await st(p);
    await p.evaluate(([x, y]) => HomeGame.test.hear({ t: 'act', k: 'dance', x, y, f: 0 }), [s2.yy.x, s2.yy.y]); await sleep(250);
    await p.evaluate(([x]) => HomeGame.test.walk(x + 8, 0, 90.4), [s2.cs.x]); await sleep(200);
    ok(!(await dancers()).on, 'you walk off: the dancing stops');
    await idle(p);
    // a hug for YY on the sofa stands her up for it too (she was held down on one phone before)
    await p.evaluate(() => HomeGame.test.hear({ t: 'sit', s: 1 }));
    await p.waitForFunction(() => HomeGame.test.state().yy.sit >= 0, null, { timeout: 9000 }).catch(() => {});
    await p.evaluate(() => HomeGame.test.teleport(63.4, 0, 89.8)); await sleep(200);
    await p.evaluate(() => HomeGame.test.interact('hug')); await sleep(2600);
    ok((await st(p)).yy.sit < 0 && !(await p.evaluate(() => document.querySelector('.hm-ch[data-k="yy"]').classList.contains('hm-sit'))), 'a hug for YY on the sofa: she stands up for it');
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  {
    // reduced motion: you dance in name only — nothing moves, no notes rise
    const { p, ctx, errs } = await open(browser, { reduced: true, data: seed({ owned: AV16, save: save16({ x: 70, y: 90.4, f: 0 }), entries: POINTS(3000) }) });
    await enter(p); await sleep(400);
    await p.evaluate(() => HomeGame.test.avToggle()); await sleep(300);
    const me = await st(p);
    await p.evaluate(([x, y]) => HomeGame.test.fakePeer(x - 6, y, 0), [me.cs.x, me.cs.y]); await sleep(200);
    await p.evaluate(() => { window.__notes = 0; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('hm-pop') && /[♪♫]/.test(n.textContent)) window.__notes++; }).observe(document.querySelector('.hm-actors'), { childList: true }); });
    await p.evaluate(() => HomeGame.test.interact('dance'));
    await p.waitForFunction(() => HomeGame.test.dance(), null, { timeout: 9000 }).catch(() => {}); await sleep(3000);
    const r = await p.evaluate(() => ({ on: HomeGame.test.dance(), a: [...document.querySelectorAll('.hm-ch .hm-bd')].map(e => getComputedStyle(e).animationName), notes: window.__notes }));
    ok(r.on && r.a.every(a => a === 'none') && r.notes === 0, `reduced motion: 跳舞 still happens, nothing moves, no notes (${JSON.stringify(r)})`);
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
    await ctx.close();
  }
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
