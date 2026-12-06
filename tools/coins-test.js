// 🪙 Coins from the games (v-110, asked 2026-11-30: 「help me build if play game also can earn money to buy items」; the user
// picked 2 a level and 30 a day). On demo data and a faked clock:
//   python3 -m http.server 8765        then:  node tools/coins-test.js   (or APP_URL=http://localhost:PORT/index.html)
//
// - the 小游戏 list says what a level pays and how much of today's 30 is used
// - a mini game's run pays 2 a level cleared, on its result card; the wallet (小窝币) and the pet's EXP (×2) grow with it
// - no more than 30 a day, said out loud; a new day pays again
// - each device keeps its own counter: a phone and an iPad add up (Prog's merge keeps the bigger of each, drops junk)
// - 🪙 怎么赚小窝币 (v-117): the guide from the house's chip and the shop's badge — the wallet's numbers, the six ways and
//   what each pays, today's bar, Esc / ✕, each 「去…」 going to its place (the garden's sheet inside the house), dark, 360×740,
//   and with no pet adopted yet
// One phone and an iPad, and the partner reading them, on the live backend: tools/sync-live-test.js §3c.

const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seed = () => ({
  mode: 'reward', rewardTarget: 100, punishThreshold: -80, history: [], archive: [], letters: [], photos: [],
  entries: { '2026-11': [{ id: 'e1', catId: '', catName: '测试', icon: '🧪', pts: 400, desc: 'test', charId: 'char1', month: '2026-11', date: '2026-11-01' }] },
  goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '呆呆', petSpecies: 'dog', petExp: 0, petBase: 0, petEquipped: '',
  wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24',
  categories: [], rewards: [], punishments: [], decorOwned: [], gameSaves: {},
});

(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.clock.setFixedTime(new Date('2026-11-30T20:00:00+08:00'));
  await p.route(/open-meteo|supabase\.co/, (r) => r.abort());
  await p.addInitScript((d) => { if (sessionStorage.getItem('s')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d)); sessionStorage.setItem('s', '1'); }, seed());
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove());
  await p.evaluate(() => App.demoMode()); await sleep(500);
  await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); });
  const gc = () => p.evaluate(() => App._gcTest());
  const wallet = () => p.evaluate(() => App._coinTest());
  const toast = () => p.evaluate(() => (document.querySelector('.toast.show') || document.querySelector('.toast'))?.textContent || '');

  console.log('\n1. The 小游戏 list says what a level pays');
  await p.evaluate(() => App.openGames()); await sleep(400);
  const line = await p.evaluate(() => document.querySelector('.mg-coins')?.textContent || '');
  ok(/每过一关 \+2 小窝币/.test(line) && /今天 0\/30/.test(line), `「${line}」`);
  const how = await p.evaluate(() => document.querySelector('.mg-how')?.textContent || '');
  ok(/每过一关还有 \+2 🪙 小窝币/.test(how) && /最多 30 个/.test(how), 'and the note at the bottom explains it (replays count, 30 a day)');

  console.log('\n2. A run of 接零食 that clears 3 levels pays 6, on its card; the wallet and the pet grow with it');
  const w0 = await wallet(), g0 = await gc();
  await p.evaluate(() => App.playGame('catch')); await sleep(400);
  await p.click('.mg-start'); await sleep(250);
  for (let i = 0; i < 3; i++) {
    const lv = await p.evaluate(() => { const g = App._mgTest(); g.items = []; g.got = 99; return g.lv; });
    await p.waitForFunction((lv) => App._mgTest().lv === lv + 1 && App._mgTest().pause <= 0, lv, { timeout: 5000 });
  }
  await p.evaluate(() => { const g = App._mgTest(); g.items = []; g.got = 0; g.left = .03; });
  await p.waitForFunction(() => App._mgTest().done, null, { timeout: 5000 }); await sleep(700);
  const card = await p.evaluate(() => [...document.querySelectorAll('.mg-line')].map((e) => e.textContent).join(' | '));
  const g1 = await gc(), w1 = await wallet();
  ok(/🪙 \+6 小窝币（今天 6\/30）/.test(card), `the result card: 「${card}」`);
  ok(g1.mine - g0.mine === 6 && g1.today === 6, `six coins on this phone's counter (${g0.mine} → ${g1.mine}, today ${g1.today})`);
  // (the run also paid its usual love points — a point is 1 EXP, half a coin — so those are counted in too)
  const pts = +((/💙 \+(\d+) 分/.exec(card) || [])[1] || 0);
  ok(w1.exp - w0.exp === 12 + pts && w1.balance - w0.balance === Math.floor((w0.exp + 12 + pts) / 2) - Math.floor(w0.exp / 2), `呆呆's EXP ${w0.exp} → ${w1.exp} (6 coins × 2 + ${pts} for the points), the wallet 🪙 ${w0.balance} → ${w1.balance}`);
  await p.evaluate(() => App.closeGames()); await sleep(300);

  console.log('\n3. 30 a day, said out loud; a new day pays again');
  const a1 = await p.evaluate(() => App._gcAward(12, '测试'));
  ok(a1.got === 24 && a1.today === 30, `12 levels more pay 24 — today 30/30 (${JSON.stringify(a1)})`);
  const a2 = await p.evaluate(() => App._gcAward(1, '测试')); await sleep(100);
  const t2 = await toast();
  ok(a2.got === 0 && /拿满/.test(t2), `the next level pays nothing and the app says so: 「${t2}」`);
  await p.evaluate(() => App.openGames()); await sleep(300);
  const full = await p.evaluate(() => { const e = document.querySelector('.mg-coins'); return { t: e.textContent, paid: e.classList.contains('mg-paid') }; });
  ok(full.paid && /今天 30\/30/.test(full.t), `the list shows the day is full: 「${full.t}」`);
  await p.evaluate(() => App.closeGames());
  const wFull = await wallet();
  ok(wFull.balance - w0.balance === 30 + Math.floor(pts / 2), `the wallet holds the 30 (and the run's points): 🪙 ${w0.balance} → ${wFull.balance}`);
  await p.clock.setFixedTime(new Date('2026-12-01T09:00:00+08:00'));
  const a3 = await p.evaluate(() => App._gcAward(1, '测试')), g3 = await gc();
  ok(a3.got === 2 && a3.today === 2 && g3.mine === 32, `the next morning a level pays 2 again (today ${a3.today}, ever ${g3.mine})`);
  const t3 = await toast();
  ok(/🪙 \+2 小窝币/.test(t3) && /今天 2\/30/.test(t3), `the toast: 「${t3}」`);

  console.log('\n4. Each device its own counter: a phone and an iPad add up');
  const m = await p.evaluate(() => App._progTest.merge(
    { gc: { phone1: { t: 10, d: '2026-12-01', n: 10 }, BAD: { t: 99, d: '2026-12-01', n: 1 } } },
    { gc: { phone1: { t: 6, d: '2026-12-01', n: 6 }, ipad22: { t: 4, d: '2026-12-01', n: 4 }, neg: { t: -3, d: '2026-12-01', n: 0 } } }).gc);
  ok(m && m.phone1 && m.phone1.t === 10 && m.ipad22 && m.ipad22.t === 4 && !m.BAD && !m.neg, `merged: the bigger of each device's counter, junk dropped (${JSON.stringify(m)})`);
  const none = await p.evaluate(() => 'gc' in App._progTest.merge({}, {}));
  ok(!none, 'nobody has played: the save carries no coins at all (an empty field never goes to the server)');
  const loc = await p.evaluate(() => App._progTest.local().gc);
  ok(loc && Object.values(loc).reduce((n, e) => n + e.t, 0) === 32, `this phone's progress save would carry its 32 (${JSON.stringify(loc)})`);

  console.log('\n5. 🪙 怎么赚小窝币 — the guide (v-117, asked 2026-12-06: 「can show the guide how to earn coin?」)');
  // in 我们的家: the 🪙 chip at the top opens it
  await p.evaluate(() => App.openHome());
  await p.waitForFunction(() => !!(window.HomeGame && HomeGame.test && HomeGame.test.state()), null, { timeout: 15000 }); await sleep(500);
  const chip = await p.evaluate(() => { const e = document.querySelector('.hm-coins'); return { t: e.textContent, q: !!e.querySelector('.hm-coinq'), tag: e.tagName }; });
  ok(chip.tag === 'BUTTON' && chip.q, `the house's coin chip is a button with a 「?」 on it (${JSON.stringify(chip)})`);
  await p.click('.hm-coins'); await sleep(300);
  const wl = await wallet();
  const gd = await p.evaluate(() => {
    const r = document.querySelector('.cng-root'); if (!r) return null;
    const cs = getComputedStyle(r), card = r.querySelector('.cng-card').getBoundingClientRect();
    return { now: r.querySelector('.cng-now b').textContent, sum: r.querySelector('.cng-sum').textContent, z: +cs.zIndex,
      rows: [...r.querySelectorAll('.cng-row')].map((e) => ({ k: e.dataset.k, v: e.querySelector('.cng-v').textContent, b: e.querySelector('button').getBoundingClientRect().height })),
      today: r.querySelector('.cng-today').textContent, bars: r.querySelectorAll('.cng-bar').length, focus: document.activeElement && document.activeElement.className,
      fits: card.top >= 0 && card.bottom <= innerHeight + 1 && card.left >= 0 && card.right <= innerWidth + 1,
      onTop: (() => { const b = r.querySelector('.cng-row button').getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!(e && e.closest('.cng-root')); })() };
  });
  const n = (x) => x.toLocaleString('en-US');
  ok(!!gd, 'a tap on it opens the guide over the house');
  ok(gd && gd.now === `🪙 ${n(wl.balance)}` && gd.sum.includes(n(wl.earned)) && gd.sum.includes(n(wl.spent)), `the wallet = the app's own numbers: 「${gd && gd.now} · ${gd && gd.sum}」 (balance ${wl.balance}, earned ${wl.earned}, spent ${wl.spent})`);
  const want = { game: '+2', settle: '+50', letter: '+15', photo: '+10', flower: '+10', points: '+1' };
  ok(gd && gd.rows.length === 6 && gd.rows.every((r) => want[r.k] === r.v), `six ways to earn, each with what it pays: ${gd && gd.rows.map((r) => r.k + ' ' + r.v).join(', ')}`);
  ok(gd && gd.bars === 1 && /2\/30/.test(gd.today), `today's games: your bar only in demo (no partner), and it reads today's count: 「${gd && gd.today}」`);
  ok(gd && gd.rows.every((r) => r.b >= 40) && gd.fits && gd.onTop && gd.z > 150, `fits a 390 phone, nothing over its buttons, every button ≥ 40 px tall (z ${gd && gd.z})`);
  ok(gd && /cng-x/.test(gd.focus), 'focus goes to its ✕');
  await p.keyboard.press('Escape'); await sleep(200);
  const afterEsc = await p.evaluate(() => ({ g: !!document.querySelector('.cng-root'), h: !!(window.HomeGame && HomeGame.isOpen()) }));
  ok(!afterEsc.g && afterEsc.h, `Esc closes the guide and leaves the house open (${JSON.stringify(afterEsc)})`);
  await p.click('.hm-coins'); await sleep(250);
  await p.click('.cng-x'); await sleep(200);
  ok(!(await p.evaluate(() => !!document.querySelector('.cng-root'))), '✕ closes it');
  await p.click('.hm-coins'); await sleep(250);
  await p.click('.cng-row[data-k="flower"] button'); await sleep(500);
  const garden = await p.evaluate(() => ({ g: !!document.querySelector('.cng-root'), h: HomeGame.isOpen(), sheet: (document.querySelector('.hm-mbtn[aria-pressed="true"]') || {}).dataset?.sheet || '' }));
  ok(!garden.g && garden.h && garden.sheet === 'garden', `去花园 inside the house opens the garden's sheet, not a second house (${JSON.stringify(garden)})`);
  await p.keyboard.press('Escape'); await sleep(200);
  await p.click('.hm-coins'); await sleep(250);
  await p.click('.cng-row[data-k="game"] button'); await sleep(900);
  const games = await p.evaluate(() => ({ h: !!(window.HomeGame && HomeGame.isOpen()), mg: !!document.querySelector('.mg-root:not([hidden])') }));
  ok(!games.h && games.mg, `去玩 closes the house and opens 小游戏 (${JSON.stringify(games)})`);
  await p.evaluate(() => App.closeGames()); await sleep(300);

  // 呆呆的小窝's shop: the coin badge opens it too
  await p.evaluate(() => App.showPetHome()); await sleep(600);
  await p.evaluate(() => App.openDecor()); await sleep(600);
  const badge = await p.evaluate(() => { const e = document.getElementById('decor-coins'); const r = e.getBoundingClientRect(); return { t: e.textContent, h: r.height, role: e.getAttribute('role'), one: e.getClientRects().length }; });
  ok(badge.role === 'button' && /小窝币\?$/.test(badge.t) && badge.h < 40, `the shop's coin badge says it can be tapped and stays on one line: 「${badge.t}」 (${badge.h.toFixed(0)} px)`);
  await p.click('#decor-coins'); await sleep(300);
  const overShop = await p.evaluate(() => { const r = document.querySelector('.cng-root'); if (!r) return null; const b = r.querySelector('.cng-x').getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!(e && e.closest('.cng-root')); });
  ok(overShop === true, 'a tap on it opens the guide, on top of the shop');
  await p.keyboard.press('Escape'); await sleep(200);
  const shopStill = await p.evaluate(() => ({ g: !!document.querySelector('.cng-root'), shop: getComputedStyle(document.querySelector('.decor-sheet, #modal-decor, .shop-page') || document.body).display !== 'none' }));
  ok(!shopStill.g, 'Esc closes the guide (the shop stays where it was)');
  await p.keyboard.press('Escape').catch(() => {});
  await p.evaluate(() => { try { App.closeDecor(); } catch (e) {} try { App.closePetHome(); } catch (e) {} }); await sleep(300);

  // dark, and a small phone
  await p.setViewportSize({ width: 360, height: 740 });
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; App.openCoinGuide(); }); await sleep(300);
  const dk = await p.evaluate(() => { const r = document.querySelector('.cng-root'), c = r.querySelector('.cng-card').getBoundingClientRect(), w = getComputedStyle(r.querySelector('.cng-wallet'));
    return { fits: c.top >= 0 && c.bottom <= innerHeight + 1 && c.right <= innerWidth + 1, scroll: r.querySelector('.cng-card').scrollHeight > r.querySelector('.cng-card').clientHeight + 1, bg: getComputedStyle(r.querySelector('.cng-card')).backgroundColor, ink: w.color }; });
  ok(dk.fits && !/255, 255, 255/.test(dk.bg), `dark theme at 360×740: on screen, a dark card (${dk.bg}, wallet ink ${dk.ink}${dk.scroll ? ', scrolls' : ''})`);
  await p.evaluate(() => App.closeCoinGuide());
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await p.setViewportSize({ width: 390, height: 844 });

  // nobody has adopted a pet: the wallet starts on that day, so it says so, and 去领养 goes there
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2, hasTouch: true });
  const q = await ctx2.newPage();
  q.on('pageerror', (e) => errs.push('[no pet] ' + String(e)));
  await q.clock.setFixedTime(new Date('2026-12-01T09:00:00+08:00'));
  await q.route(/open-meteo|supabase\.co/, (r) => r.abort());
  await q.addInitScript((d) => { if (sessionStorage.getItem('s')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d)); sessionStorage.setItem('s', '1'); }, { ...seed(), petSpecies: '', petName: '' });
  await q.goto(APP_URL);
  await q.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await q.evaluate(() => document.getElementById('start-page')?.remove());
  await q.evaluate(() => App.demoMode()); await sleep(500);
  await q.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); App.openCoinGuide(); }); await sleep(250);
  const ad = await q.evaluate(() => ({ t: document.querySelector('.cng-wallet')?.textContent || '', btn: !!document.querySelector('.cng-wallet [data-go="adopt"]') }));
  ok(/还没有小宠物/.test(ad.t) && ad.btn, `no pet adopted yet: the wallet says it starts that day — 「${ad.t}」`);
  await q.click('.cng-wallet [data-go="adopt"]'); await sleep(400);
  const adOpen = await q.evaluate(() => ({ m: document.getElementById('modal-pet-adopt').classList.contains('open'), g: !!document.querySelector('.cng-root') }));
  ok(adOpen.m && !adOpen.g, `去领养 opens the adoption sheet (${JSON.stringify(adOpen)})`);
  await ctx2.close();

  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
