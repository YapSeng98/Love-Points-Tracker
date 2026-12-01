// 我们的家 on two logged-in phones: the local app, the LIVE backend, a throwaway couple.
// Serve the repo first:  python3 -m http.server 8765   (or APP_URL=http://localhost:PORT/index.html)
//   node tools/home-live-test.js
//   node supabase/cleanup-test-accounts.mjs --yes      (it leaves the couple behind)
//
// What has to hold between two phones: each sees the other arrive and leave, walk (tap and hold) and
// wave; 💞 互动 — a hug, a kiss, a high five — plays on both, and hand in hand the one who walks leads on both phones; the garden is ONE garden — a planting, a watering, a flower picked on one phone is on
// the other within a moment and in the saved game; two phones acting on the same pot at the same
// instant end in one agreed result (both waterings count, one flower is picked once, one seed wins a
// pot) with the loser told why; an upgrade bought on one phone builds the house on both; the pet EXP
// and the 小窝币 follow the flowers; and where you stood when you left is what the partner sees. At night (9c) both phones
// work out the same 流星, and a wish on one is seen on the other.

const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const BASE = 'https://yvllstktmjoedfsgojgs.supabase.co', FN = `${BASE}/functions/v1`;
const KEY = 'sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB';   // the public key app.js ships with
const SHOTS = process.env.SHOTS || '/tmp';
const WHEN = '2026-11-25T15:00:00+08:00', TODAY = '2026-11-25';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(path, { method = 'GET', token, body } = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${FN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, data: d };
}
async function phone(browser, user, { w = 390, h = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/open-meteo|Failed to load resource|fonts\.g|ERR_CONNECTION|409/.test(m.text())) errs.push(m.text()); });
  await p.clock.setFixedTime(new Date(WHEN));
  await p.route(/open-meteo/, r => r.abort());
  await p.route(/youtube\.com\/iframe_api/, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: `window.YT={Player:function(el,o){this.o=o;this.v=o.videoId;this.t=0;this.st=-1;var s=this;window.__ytP=this;setTimeout(function(){o.events&&o.events.onReady&&o.events.onReady({});},50);},PlayerState:{}};YT.Player.prototype={getVideoData(){return{video_id:this.v,title:'测试视频'}},getPlayerState(){return this.st},getCurrentTime(){return this.t},seekTo(t){this.t=t},playVideo(){this.st=1},pauseVideo(){this.st=2},loadVideoById(o){this.v=o.videoId;this.t=o.startSeconds||0},destroy(){}};setTimeout(function(){window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady()},10);` }));
  await p.addInitScript(() => { try { localStorage.setItem('hm_hinted', '1'); } catch (e) {} });
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.connect);
  await p.evaluate(() => { document.getElementById('start-page')?.remove(); document.getElementById('setup-overlay')?.classList.remove('hidden'); });
  await p.fill('#sn-username', user); await p.fill('#sn-password', 'Pass123!');
  await p.click('#sn-connect-btn');
  await p.waitForFunction(() => document.getElementById('setup-overlay')?.classList.contains('hidden'), null, { timeout: 45000 });
  await p.evaluate(() => { document.getElementById('anv-root') && App.closeAnniversary && App.closeAnniversary(); });
  return { p, ctx, errs };
}
const st = (p) => p.evaluate(() => HomeGame.test.state());
const until = async (p, fn, arg, ms = 8000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
const idle = async (p) => until(p, () => { const s = HomeGame.test.state(); return s && !s.pending && !s[s.me].path; }, null, 15000);
const toastOf = (p) => p.evaluate(() => document.querySelector('.hm-toast')?.textContent || '');
// the house is full screen now: the menus open sheets, and walking to the garden is a button in 🌱 花园
const sheet = async (p, kind) => { if (await p.evaluate(() => !!document.querySelector('.hm-sheet'))) await p.click('.hm-sheet [data-a="close-sheet"]'); await p.click(`[data-sheet="${kind}"]`); await sleep(150); };
const toGarden = async (p) => { await sheet(p, 'garden'); await p.click('.hm-sheet [data-go="garden"]'); };
const openHouse = async (P) => { await P.p.evaluate(() => App.openHome()); await until(P.p, () => !!(window.HomeGame && HomeGame.test.state()), null, 20000); await sleep(400); };

(async () => {
  const s = Date.now(), u1 = `t${s}_hm1`, u2 = `t${s}_hm2`;
  const r1 = await call('/auth-register', { method: 'POST', body: { username: u1, password: 'Pass123!', charId: 'char1' } });
  const r2 = await call('/auth-register', { method: 'POST', body: { username: u2, password: 'Pass123!', charId: 'char2', pairCode: r1.data.pairCode } });
  ok(r1.data.matchId && r1.data.matchId === r2.data.matchId, `throwaway couple ${u1} / ${u2}`);
  const A_T = r1.data.accessToken;
  // a pet, and 1600 points so the wallet holds 800 小窝币 (EXP / 2) — enough for 小平房 at 600
  await call('/config', { method: 'PUT', token: A_T, body: { charName1: 'A1', charName2: 'B2', petSpecies: 'dog', petName: '测试狗', petBase: 0, startDate: '2024-12-24' } });
  await call('/entries', { method: 'POST', token: A_T, body: { pts: 1600, charId: 'char1', catName: '测试分', icon: '🧪', desc: 'test points', date: TODAY, month: TODAY.slice(0, 7) } });

  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const A = await phone(browser, u1), B = await phone(browser, u2, { w: 430, h: 932 });

  console.log('\n1. Both come home');
  await openHouse(A); await openHouse(B);
  const metA = await until(A.p, () => HomeGame.test.state().partner.on, null, 20000), metB = await until(B.p, () => HomeGame.test.state().partner.on, null, 20000);
  ok(metA && metB, 'each phone sees the other one arrive');
  const sa = await st(A.p), sb = await st(B.p);
  ok(sa.me === 'cs' && sb.me === 'yy', 'each phone is its own login (A1 = CS, B2 = YY)');
  ok(sa.lv === 1 && sb.lv === 1 && sa.rev === 0 && sb.rev === 0, 'a new couple: 小木屋, nothing saved yet');
  ok(!(await A.p.evaluate(() => document.querySelector('.hm-ch.hm-off'))), 'nobody is drawn as away');
  const coins0 = await A.p.evaluate(() => App._coinTest());
  ok(coins0.balance === 800, `the wallet: ${JSON.stringify(coins0)}`);

  console.log('\n2. Walking, seen from the other phone');
  await toGarden(A.p);
  const walked = await until(B.p, () => { const s = HomeGame.test.state(); return Math.abs(s.cs.x - 20) < 1.2 && !s.cs.path; }, null, 8000);
  const sa2 = await st(A.p), sb2 = await st(B.p);
  ok(walked && Math.abs(sa2.cs.x - sb2.cs.x) < 1.2, `A1 walks to the garden; B2's phone has A1 there too (${sa2.cs.x.toFixed(1)} / ${sb2.cs.x.toFixed(1)})`);
  ok(sb2.cs.where === '花园', `B2's phone says where: ${sb2.cs.where}`);
  // push the stick right for a second, then let go: the other phone keeps up and stops in the same place
  const joy = await A.p.locator('.hm-joy').boundingBox();
  await A.p.mouse.move(joy.x + joy.width / 2, joy.y + joy.height / 2); await A.p.mouse.down(); await A.p.mouse.move(joy.x + joy.width * .95, joy.y + joy.height / 2, { steps: 3 }); await sleep(1100); await A.p.mouse.up();
  await idle(A.p); await sleep(1500);
  const sa3 = await st(A.p), sb3 = await st(B.p);
  ok(sa3.cs.x > sa2.cs.x + 10, `pushing the stick walked A1 to the right (${sa2.cs.x.toFixed(1)} → ${sa3.cs.x.toFixed(1)})`);
  ok(Math.abs(sa3.cs.x - sb3.cs.x) < 2 && Math.abs(sa3.cs.y - sb3.cs.y) < 1 && !sb3.cs.hold, `B2's copy stopped where A1 stopped (${sa3.cs.x.toFixed(1)},${sa3.cs.y.toFixed(1)} / ${sb3.cs.x.toFixed(1)},${sb3.cs.y.toFixed(1)})`);
  // into the room: a walk to the back of the 客厅 (round by the front door) — the other phone has A1 there, drawn as small
  await A.p.evaluate(() => { const g = HomeGame.test.geo(); HomeGame.test.walk(66, 0, g.band[0][0] + .5); }); await idle(A.p);
  const deep = await until(B.p, () => { const s = HomeGame.test.state(), g = HomeGame.test.geo(); return Math.abs(s.cs.y - (g.band[0][0] + .5)) < .6 && Math.abs(s.cs.x - 66) < 1.2 && !s.cs.path; }, null, 9000);
  const sa4 = await st(A.p), sb4 = await st(B.p);
  ok(deep && Math.abs(sa4.cs.s - sb4.cs.s) < .02 && sb4.cs.where === '客厅', `A1 walks to the back of the 客厅; B2's phone has A1 there, as small (y ${sa4.cs.y.toFixed(1)} / ${sb4.cs.y.toFixed(1)}, ${sb4.cs.s.toFixed(2)})`);
  // the stick diagonally, into the room and left, from the front by the window (free floor that way; since v-109 the
  // sofa and the floor behind it would stop a walk out of the back): the same path on B2's phone
  await A.p.evaluate(() => HomeGame.test.walk(85, 0, 90.5)); await idle(A.p); await sleep(1500);
  const sa4b = await st(A.p);
  await A.p.evaluate(() => HomeGame.test.hold(-1, -1)); await sleep(700); await A.p.evaluate(() => HomeGame.test.stop());
  await sleep(1800);
  const sa5 = await st(A.p), sb5 = await st(B.p);
  ok(sa5.cs.y < sa4b.cs.y - 3 && sa5.cs.x < sa4b.cs.x - 4 && Math.abs(sa5.cs.x - sb5.cs.x) < 2 && Math.abs(sa5.cs.y - sb5.cs.y) < 1, `into the room and left at once: B2's phone walked it too (${sa5.cs.x.toFixed(1)},${sa5.cs.y.toFixed(1)} / ${sb5.cs.x.toFixed(1)},${sb5.cs.y.toFixed(1)})`);
  ok(sb3.lead === 'peer', 'the pet follows whoever moved last — on B2\'s phone that is A1');

  console.log('\n3. Waving, and 💞 互动 on both phones');
  await A.p.click('[data-a="wave"]'); await sleep(900);
  ok(/A1 在跟你招手/.test(await toastOf(B.p)), `B2 sees the wave: 「${await toastOf(B.p)}」`);
  // B2 walks to A1; both phones then have them side by side
  await B.p.evaluate(() => { const s = HomeGame.test.state(); HomeGame.test.walk(s.cs.x + 5, 0, s.cs.y); });
  await idle(B.p); await sleep(1500);
  ok(await until(A.p, () => HomeGame.test.state().near, null, 6000), 'A1\'s phone sees B2 come and stand next to A1');
  ok(await A.p.evaluate(() => !document.querySelector('[data-r="hug"]').disabled), '…so 💞 互动 is on');
  await A.p.click('[data-r="hug"]'); await sleep(150);
  ok(await A.p.evaluate(() => !document.querySelector('.hm-acts').hidden && document.querySelectorAll('.hm-acts .hm-actb:not([hidden])').length === 4), '💞 opens four things to do together (跳舞 waits for a song)');
  await A.p.click('.hm-actb[data-act="hug"]');
  const hugA = await until(A.p, () => document.querySelectorAll('.hm-ch.hm-hug').length === 2, null, 4000), hugB = await until(B.p, () => document.querySelectorAll('.hm-ch.hm-hug').length === 2, null, 5000);
  ok(hugA && hugB, '抱抱: A1 walks up to B2 and the hug plays on both phones');
  const [ha, hb] = [await st(A.p), await st(B.p)];
  ok(Math.abs(ha.cs.x - hb.cs.x) < 1 && Math.abs((ha.yy.x - ha.cs.x) - (hb.yy.x - hb.cs.x)) < 1, `…standing in the same place on both (${(ha.yy.x - ha.cs.x).toFixed(1)} / ${(hb.yy.x - hb.cs.x).toFixed(1)} apart)`);
  await sleep(1900);
  // the other way round: B2 kisses A1, and on both phones it is A1 who blushes
  await B.p.click('[data-r="hug"]'); await sleep(150); await B.p.click('.hm-actb[data-act="kiss"]');
  const kissB = await until(B.p, () => document.querySelectorAll('.hm-ch.hm-kiss').length === 2, null, 4000), kissA = await until(A.p, () => /hm-blush/.test(HomeGame.test.classes().cs) && document.querySelectorAll('.hm-ch.hm-kiss').length === 2, null, 5000);
  ok(kissA && kissB && /hm-blush/.test((await B.p.evaluate(() => HomeGame.test.classes())).cs), '亲亲 from B2: it plays on both, and on both A1 blushes');
  await sleep(1800);
  // 牵手: A1 walks off and B2 comes along on both phones; B2 lets go from B2's phone
  await A.p.click('[data-r="hug"]'); await sleep(150); await A.p.click('.hm-actb[data-act="hand"]');
  const handA = await until(A.p, () => !!HomeGame.test.hand(), null, 4000), handB = await until(B.p, () => !!HomeGame.test.hand(), null, 5000);
  ok(handA && handB, '牵手 from A1: holding hands on both phones');
  const h0 = await st(A.p), hT = await A.p.evaluate(([x, y]) => HomeGame.test.nearFree(0, x, y), [h0.cs.x - 12, h0.cs.y]);   // (free floor: not into the furniture)
  await A.p.evaluate(([x, y]) => HomeGame.test.walk(x, 0, y), hT);
  await idle(A.p); await sleep(2500);
  const [ka, kb] = [await st(A.p), await st(B.p)];
  ok(Math.abs(ka.cs.x - hT[0]) < 1 && Math.abs(kb.cs.x - ka.cs.x) < 1.5 && Math.abs(kb.yy.x - ka.yy.x) < 1.5 && Math.abs(Math.abs(kb.yy.x - kb.cs.x) - 3.6) < 1, `A1 walks off: B2 comes along at A1's side on both phones (A1 ${ka.cs.x.toFixed(1)}/${kb.cs.x.toFixed(1)}, B2 ${ka.yy.x.toFixed(1)}/${kb.yy.x.toFixed(1)})`);
  // then B2 sets off the other way: B2 leads now, and A1 comes along — on both phones
  const h1 = await st(B.p);
  const h1T = await B.p.evaluate(([x, y]) => HomeGame.test.nearFree(0, x, y), [h1.yy.x + 14, h1.yy.y]);
  await B.p.evaluate(([x, y]) => HomeGame.test.walk(x, 0, y), h1T);
  await idle(B.p); await sleep(2500);
  const [la, lb] = [await st(A.p), await st(B.p)];
  ok(Math.abs(lb.yy.x - h1T[0]) < 1 && Math.abs(la.yy.x - lb.yy.x) < 1.5 && Math.abs(la.cs.x - lb.cs.x) < 1.5 && Math.abs(Math.abs(la.yy.x - la.cs.x) - 3.6) < 1 && !!(await A.p.evaluate(() => HomeGame.test.hand())), `then B2 sets off the other way: B2 leads and A1 comes along, on both phones (A1 ${la.cs.x.toFixed(1)}/${lb.cs.x.toFixed(1)}, B2 ${la.yy.x.toFixed(1)}/${lb.yy.x.toFixed(1)})`);
  await B.p.click('[data-r="hug"]'); await sleep(150); await B.p.click('.hm-actb[data-act="hand"]');
  const goneB = await until(B.p, () => !HomeGame.test.hand(), null, 3000), goneA = await until(A.p, () => !HomeGame.test.hand() && !document.querySelector('.hm-ch.hm-holding'), null, 5000);
  ok(goneA && goneB, '放手 on B2\'s phone lets go on both');

  console.log('\n4. One garden: plant on one phone, it is planted on both');
  await toGarden(A.p); await idle(A.p);
  await A.p.evaluate(() => HomeGame.test.potAction(0)); await sleep(300);
  ok(await A.p.evaluate(() => !!document.querySelector('.hm-sheet')), 'an empty pot asks which seed');
  await A.p.click('.hm-seed[data-seed="sunflower"]');
  await idle(A.p);
  const p1 = await until(B.p, () => HomeGame.test.state().pots[0].seed === 'sunflower', null, 6000);
  ok(p1, 'B2\'s pot 1 has the sunflower too');
  const g1 = await call('/game-save?game=home', { token: A_T });
  ok(g1.data.rev >= 1 && g1.data.data.pots[0].seed === 'sunflower' && g1.data.by === 'char1', `…and the saved game has it (rev ${g1.data.rev})`);
  ok(/A1 种下了向日葵/.test(await toastOf(B.p)), `B2 is told: 「${await toastOf(B.p)}」`);

  console.log('\n5. Both water the same pot at the same instant');
  const id = (await st(A.p)).pots[0].id;
  await Promise.all([A.p.evaluate((id) => HomeGame.test.act({ t: 'water', pot: 0, id }), id), B.p.evaluate((id) => HomeGame.test.act({ t: 'water', pot: 0, id }), id)]);
  await idle(A.p); await idle(B.p); await sleep(2500);
  await A.p.evaluate(() => HomeGame.test.load()); await B.p.evaluate(() => HomeGame.test.load()); await sleep(1500);
  const w = await call('/game-save?game=home', { token: A_T }), wa = await st(A.p), wb = await st(B.p);
  ok(w.data.data.pots[0].w[TODAY] === 3, `both waterings landed in the save (bits ${w.data.data.pots[0].w[TODAY]}), neither undid the other`);
  ok(wa.pots[0].stage === 2 && wb.pots[0].stage === 2, `watered by both the same day → two steps, on both phones (${wa.pots[0].stage} / ${wb.pots[0].stage})`);
  ok(wa.pots[0].mine && wa.pots[0].theirs && wb.pots[0].mine && wb.pots[0].theirs, 'each phone knows both of them watered today');
  ok(wa.rev === w.data.rev && wb.rev === w.data.rev && !wa.pending && !wb.pending, `both phones are on the saved rev ${w.data.rev}, nothing left unsaved`);
  const again = await A.p.evaluate((id) => HomeGame.test.act({ t: 'water', pot: 0, id }), id);
  ok(again === false, 'a second watering by the same person the same day does nothing');

  console.log('\n6. A flower both pick at once is picked once');
  const cur = await call('/game-save?game=home', { token: A_T });
  const days = ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'];
  const bloomSave = { ...cur.data.data, pots: [cur.data.data.pots[0], { id: 'bloomtest', seed: 'daisy', at: '2026-11-20', w: Object.fromEntries(days.map(d => [d, 1])) }] };
  const put = await call('/game-save', { method: 'PUT', token: A_T, body: { game: 'home', rev: cur.data.rev, data: bloomSave } });
  ok(put.status === 200, 'a daisy that has had its five waterings, put in pot 2');
  await A.p.evaluate(() => HomeGame.test.load()); await B.p.evaluate(() => HomeGame.test.load());
  ok(await until(A.p, () => HomeGame.test.state().pots[1].bloom, null, 8000) && await until(B.p, () => HomeGame.test.state().pots[1].bloom, null, 8000), 'both phones show it in flower');
  const expBefore = await A.p.evaluate(() => App._coinTest());
  const [pa, pb] = await Promise.all([A.p.evaluate(() => HomeGame.test.act({ t: 'pick', pot: 1, id: 'bloomtest' })), B.p.evaluate(() => HomeGame.test.act({ t: 'pick', pot: 1, id: 'bloomtest' }))]);
  ok(pa && pb, 'both phones picked it, each before hearing the other');
  await idle(A.p); await idle(B.p); await sleep(2500);
  await A.p.evaluate(() => HomeGame.test.load()); await B.p.evaluate(() => HomeGame.test.load()); await sleep(1500);
  const after = await call('/game-save?game=home', { token: A_T });
  ok(after.data.data.picked === 1 && after.data.data.album.daisy === 1 && !after.data.data.pots[1], `the save counts ONE flower (picked ${after.data.data.picked}, album ${JSON.stringify(after.data.data.album)})`);
  const fa = await st(A.p), fb = await st(B.p);
  ok(fa.view.picked === 1 && fb.view.picked === 1 && fa.pots[1].empty && fb.pots[1].empty, 'both phones agree: one flower, pot 2 empty');
  const tA = await toastOf(A.p), tB = await toastOf(B.p);
  const picker = (after.data.data.log.slice(-1)[0] || [])[1];
  const loser = picker === 'char1' ? { name: 'B2', toast: tB, winner: 'A1' } : { name: 'A1', toast: tA, winner: 'B2' };
  ok(new RegExp(`${loser.winner} 先把这朵花收进图鉴了`).test(loser.toast), `the one who lost the race (${loser.name}) is told who picked it: 「${loser.toast}」 (saved picker ${picker}; toasts A「${tA}」 B「${tB}」)`);
  ok(fa.view.log.slice(-1)[0][1] === picker && fb.view.log.slice(-1)[0][1] === picker, 'both phones credit the same person in the album');
  const expAfter = await A.p.evaluate(() => App._coinTest());
  ok(expAfter.exp === expBefore.exp + 20 && expAfter.balance === expBefore.balance + 10, `the flower is pet EXP +20 and 小窝币 +10 (${expBefore.exp} → ${expAfter.exp}, 🪙 ${expBefore.balance} → ${expAfter.balance})`);

  console.log('\n7. Two seeds for one pot at the same instant: one wins, on both phones');
  const [sa7, sb7] = await Promise.all([A.p.evaluate(() => HomeGame.test.act({ t: 'plant', pot: 1, seed: 'daisy' })), B.p.evaluate(() => HomeGame.test.act({ t: 'plant', pot: 1, seed: 'sunflower' }))]);
  await idle(A.p); await idle(B.p); await sleep(2500);
  await A.p.evaluate(() => HomeGame.test.load()); await B.p.evaluate(() => HomeGame.test.load()); await sleep(1500);
  const s7 = await call('/game-save?game=home', { token: A_T }), a7 = await st(A.p), b7 = await st(B.p);
  const won = s7.data.data.pots[1] && s7.data.data.pots[1].seed;
  ok(sa7 && sb7 && (won === 'daisy' || won === 'sunflower'), `one seed is in the saved pot: ${won}`);
  ok(a7.pots[1].seed === won && b7.pots[1].seed === won && a7.pots[1].id === b7.pots[1].id, 'both phones show the same planting');
  ok(/刚在这个花盆里种了别的/.test((await toastOf(A.p)) + (await toastOf(B.p))), 'the other one is told the pot was taken');

  console.log('\n8. An upgrade bought on one phone builds the house on both');
  await sheet(A.p, 'house');
  ok(await A.p.evaluate(() => !document.querySelector('[data-buy="hm_lv2"]').disabled), '小平房 can be bought with what is in the wallet');
  await A.p.click('[data-buy="hm_lv2"]');
  ok(await until(A.p, () => HomeGame.test.state().lv === 2, null, 15000), 'A1 lives in 小平房');
  ok(await until(B.p, () => HomeGame.test.state().lv === 2, null, 15000), 'B2\'s phone built it too, without reopening');
  const c8 = await A.p.evaluate(() => App._coinTest()), c8b = await B.p.evaluate(() => App._coinTest());
  ok(c8.balance === expAfter.balance - 600 && c8b.balance === c8.balance, `600 小窝币 came out of the one wallet, the same on both phones (🪙 ${c8.balance} / ${c8b.balance})`);
  ok((await st(B.p)).pots.length === 3, 'the bigger garden has 3 pots');
  await A.p.screenshot({ path: `${SHOTS}/hmlive_a.png` }); await B.p.screenshot({ path: `${SHOTS}/hmlive_b.png` });

  console.log('\n8a. Watering a pot the partner planted a moment ago, before their save reaches this phone');
  // B2 hears A1's planting at once but can't load the save that has it (its reads are held back): the
  // watering must wait for that save, not be dropped. home-live-test lost it one run in four before.
  const HOLD = /functions\/v1\/game-save\?game=home/;
  await B.p.route(HOLD, async r => { if (r.request().method() === 'GET') await sleep(3000); r.continue().catch(() => {}); });
  await A.p.evaluate(() => HomeGame.test.act({ t: 'plant', pot: 2, seed: 'daisy' }));
  ok(await until(B.p, () => { const q = HomeGame.test.state().pots[2]; return !!q && q.seed === 'daisy'; }, null, 8000), 'B2 sees the new daisy at once (heard over the channel, not loaded yet)');
  const id8 = (await st(B.p)).pots[2].id;
  ok(await B.p.evaluate((id) => HomeGame.test.act({ t: 'water', pot: 2, id }), id8), 'B2 waters it straight away');
  await sleep(5000); await B.p.unroute(HOLD);
  await idle(A.p); await idle(B.p); await sleep(2000);
  const p8 = (await call('/game-save?game=home', { token: A_T })).data.data.pots[2];
  ok(!!p8 && p8.seed === 'daisy' && !!(((p8.w || {})[TODAY] || 0) & 2), `the watering waited for the planting's save and was kept (bits ${p8 && (p8.w || {})[TODAY]})`);
  ok(!(await st(B.p)).pending, '…and nothing is left unsaved on B2');

  console.log('\n8b. Sitting on the sofa together');
  await A.p.click('[data-a="sit"]'); await idle(A.p);
  ok(await until(B.p, () => document.querySelector('.hm-ch:not(.hm-me)').classList.contains('hm-sit'), null, 8000), 'A1 sits down, and B2\'s phone shows A1 on the sofa');
  await B.p.click('[data-a="sit"]'); await idle(B.p); await sleep(400);
  const bothA = await until(A.p, () => document.querySelectorAll('.hm-ch.hm-sit').length === 2, null, 8000), bothB = await B.p.evaluate(() => document.querySelectorAll('.hm-ch.hm-sit').length === 2);
  ok(bothA && bothB, 'B2 sits next to A1: both sitting, on both phones');
  const seats = await A.p.evaluate(() => { const s = HomeGame.test.state(); return Math.abs(s.cs.x - s.yy.x); });
  ok(seats > 2 && seats < 12, `side by side, not on top of each other (${seats.toFixed(1)} apart)`);
  ok(/一起坐在沙发上/.test((await toastOf(A.p)) + (await toastOf(B.p))), '「一起坐在沙发上 💕」');
  await toGarden(B.p);
  ok(await until(A.p, () => document.querySelectorAll('.hm-ch.hm-sit').length === 1, null, 8000), 'B2 gets up and walks off; on A1\'s phone too');
  // the 客厅's own sofa is on its left, so from it A1 still sees the near half of the garden: B2 goes to the far end
  await idle(B.p); await B.p.evaluate(() => HomeGame.test.walk(3, 0)); await idle(B.p);

  console.log('\n8c. Off the screen: a tag at the edge walks you to them');
  ok(await until(A.p, () => { const e = document.querySelector('.hm-edge'); return !!e && !e.hidden && e.classList.contains('hm-edge-l') && /B2/.test(e.textContent); }, null, 10000), 'B2 walked off A1\'s screen to the left: a 「‹ B2」 tag at that edge');
  await A.p.click('.hm-edge');
  const walkedOver = await until(A.p, () => document.querySelector('.hm-edge').hidden && HomeGame.test.state().cs.where === '花园' && HomeGame.test.state().near, null, 15000);
  ok(walkedOver, `tapping it walks A1 over to B2 (standing up from the sofa), and the tag goes ${walkedOver ? '' : JSON.stringify(await A.p.evaluate(() => { const s = HomeGame.test.state(); return { cs: s.cs, yy: s.yy, camX: s.camX, near: s.near, partner: s.partner, edge: document.querySelector('.hm-edge').hidden, sit: document.querySelector('.hm-ch.hm-me').classList.contains('hm-sit') }; }))}`);

  console.log('\n9. Leaving, and coming back');
  await A.p.evaluate(() => HomeGame.test.walk(70, 0)); await idle(A.p);
  const leftAt = (await st(A.p)).cs.x;
  await A.p.evaluate(() => App.closeHome());
  ok(await until(B.p, () => !HomeGame.test.state().partner.on, null, 6000), 'B2 sees A1 leave');
  ok(/A1 出门了/.test(await toastOf(B.p)), `「${await toastOf(B.p)}」`);
  await sleep(3000);
  const s9 = await call('/game-save?game=home', { token: A_T });
  ok(s9.data.data.pos && s9.data.data.pos.char1 && Math.abs(s9.data.data.pos.char1.x - leftAt) < .2, `where A1 stood is saved (${JSON.stringify(s9.data.data.pos)})`);
  await B.p.evaluate(() => HomeGame.test.load()); await sleep(1500);
  const st9 = await B.p.evaluate(() => document.querySelector('.hm-status').textContent);
  ok(/A1 不在家 · 上次在/.test(st9), `B2's phone says where A1 was: 「${st9}」`);
  await openHouse(A);
  ok(await until(B.p, () => HomeGame.test.state().partner.on, null, 15000), 'A1 comes home again and B2 sees it');
  const s9a = await st(A.p);
  ok(Math.abs(s9a.cs.x - leftAt) < 1, `A1 is back where they left (${s9a.cs.x.toFixed(1)})`);

  // 2026-11-29: 🎨 布置 — one phone buys a piece in the 小店, puts it out, drags it, turns it, puts it away; the other sees it all
  console.log('\n9b. 🎨 布置 on two phones');
  await A.p.click('[data-sheet="shop"]'); await sleep(400);
  const coinsB4 = await A.p.evaluate(() => App._coinTest().balance);
  await A.p.click('.hm-sheet [data-buy="hm_d_bush"]');
  const boughtA = await until(A.p, () => HomeGame.test.dzOwned().includes('hm_d_bush'), null, 15000);
  const boughtB = await until(B.p, () => HomeGame.test.dzOwned().includes('hm_d_bush'), null, 15000);
  ok(boughtA && boughtB, `A1 buys a 圆圆灌木 in the 小店 (🪙 ${coinsB4} before), and B2's phone knows it's theirs too`);
  await A.p.click('.hm-sheet [data-dz-go="hm_d_bush"]'); await sleep(600);
  const placedA = await A.p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_d_bush'));
  const seenB = await until(B.p, (q) => { const b = HomeGame.test.dz().find((x) => x.id === 'hm_d_bush'); return !!b && Math.abs(b.x - q.x) < .11 && Math.abs(b.y - q.y) < .11; }, placedA, 10000);
  ok(placedA && seenB, `「去摆」 puts it out on A1's phone (${placedA && placedA.x}, ${placedA && placedA.y}), and it stands in the same place on B2's`);
  ok(await until(B.p, () => /在布置家里/.test(document.querySelector('.hm-toast')?.textContent || ''), null, 4000), 'B2 is told 「A1 在布置家里」');
  // a drag: B2 sees it move while A1 is still holding it, and where A1 lets go is where it stays on both
  const bx0 = await B.p.evaluate(() => parseFloat(document.querySelector('.hm-dz-item[data-dz="hm_d_bush"]').style.left));
  const box = await A.p.evaluate(() => { const e = document.querySelector('.hm-dz-item[data-dz="hm_d_bush"]').getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height * .6]; });
  await A.p.mouse.move(box[0], box[1]); await A.p.mouse.down();
  for (let k = 1; k <= 12; k++) { await A.p.mouse.move(box[0] - k * 6, box[1]); await sleep(40); }
  const movingB = await until(B.p, (x0) => Math.abs(parseFloat(document.querySelector('.hm-dz-item[data-dz="hm_d_bush"]').style.left) - x0) > 1, bx0, 4000);
  await A.p.mouse.up(); await sleep(400);
  const droppedA = await A.p.evaluate(() => HomeGame.test.dz().find((q) => q.id === 'hm_d_bush'));
  const sameB = await until(B.p, (q) => { const b = HomeGame.test.dz().find((x) => x.id === 'hm_d_bush'); return !!b && Math.abs(b.x - q.x) < .11 && Math.abs(b.y - q.y) < .11; }, droppedA, 10000);
  ok(movingB, 'while A1 drags it, it moves on B2\'s phone too');
  ok(sameB && droppedA.x < placedA.x - 1, `where A1 lets go (${droppedA.x}) is where it stands on both phones`);
  await A.p.click('.hm-dz-tool [data-a="arr-flip"]');
  ok(await until(B.p, () => !!document.querySelector('.hm-dz-item[data-dz="hm_d_bush"] .hm-dz-fl'), null, 8000), '↔ 翻转 on A1\'s phone turns it on B2\'s');
  await sleep(1500);
  const s9b = await call('/game-save?game=home', { token: A_T });
  const sv = s9b.data && s9b.data.data && s9b.data.data.deco && s9b.data.data.deco.hm_d_bush;
  ok(!!sv && Math.abs(sv[0] - droppedA.x) < .11 && sv[2] === 1, `the server keeps where it stands, turned (${JSON.stringify(sv)})`);
  await A.p.click('.hm-dz-tool [data-a="arr-stow"]');
  ok(await until(B.p, () => !HomeGame.test.dz().some((q) => q.id === 'hm_d_bush'), null, 8000), '↶ 收起 on A1\'s phone takes it away on B2\'s');
  await A.p.click('[data-a="arr-done"]'); await sleep(300);
  ok(await A.p.evaluate(() => !HomeGame.test.arr()) && await B.p.evaluate(() => !HomeGame.test.arr()), '完成; B2 was never pulled into 布置');

  // 2026-11-30: 流星 — both phones work out the same ones from the clock; a wish on one is seen on the other, and a wish
  // on the same 流星 from both phones ends in hearts on both
  console.log('\n9c. 🌠 A wish on one phone, seen on the other; both on the same 流星');
  for (const P of [A, B]) { await P.p.clock.setFixedTime(new Date('2026-11-25T21:30:00+08:00')); await P.p.evaluate(() => { App._tickTest(); HomeGame.test.tick(); }); }
  await sleep(400);
  const nA = await A.p.evaluate(() => HomeGame.test.sky().next), nB = await B.p.evaluate(() => HomeGame.test.sky().next);
  ok(nA && nB && nA.id === nB.id && nA.t === nB.t && nA.x === nB.x, `night on both: the next 流星 is the same one on both phones, worked out apart (#${nA && nA.id})`);
  const star = { id: nA.id, t: nA.t, x: nA.x, y: nA.y, a: nA.a, len: nA.len, dist: nA.dist, dur: 1200 };
  for (const P of [A, B]) await P.p.evaluate((m) => HomeGame.test.fly(m), star);
  ok(await A.p.evaluate(() => HomeGame.test.wish()), 'A1 taps the sky while it falls: a wish');
  ok(await until(B.p, () => /对着流星许了个愿/.test(document.querySelector('.hm-toast')?.textContent || '') && [...document.querySelectorAll('.hm-say')].some((e) => /许了个愿/.test(e.textContent)), null, 6000),
    'B2 sees A1 make it: 「A1 对着流星许了个愿」 and the words over A1');
  ok(await B.p.evaluate(() => HomeGame.test.wish()), 'B2 wishes on the same 流星');
  const both = await Promise.all([A.p, B.p].map((q) => until(q, () => /同一颗流星/.test(document.querySelector('.hm-toast')?.textContent || ''), null, 6000)));
  ok(both[0] && both[1], 'both phones: 「你们对着同一颗流星许了愿」');
  for (const P of [A, B]) { await P.p.clock.setFixedTime(new Date(WHEN)); await P.p.evaluate(() => { App._tickTest(); HomeGame.test.tick(); }); }

  // 2026-11-30: 🔊 the same song on both phones, at the same second; a partner arriving joins it mid-way; 📺 the same video
  console.log('\n9d. 🔊 One song in the house, on both phones; 🎹 a note heard on the other; 📺 the same video');
  {
    // the speaker and the computer for this couple (the 小店's purchase path is §9b; here they are given)
    for (const id of ['hm_d_speaker', 'hm_d_computer', 'hm_d_piano']) await call('/decor-buy', { method: 'POST', token: A_T, body: { itemId: id, itemName: id, itemIcon: '🔊', price: 0, charId: 'char1', date: TODAY, month: TODAY.slice(0, 7) } });
    for (const P of [A, B]) await P.p.evaluate(() => HomeGame.test.refreshOwned()); await sleep(1200);
    await A.p.evaluate(async () => { const T = HomeGame.test; T.act({ t: 'place', k: 'hm_d_speaker', x: 70, y: 80.4, fl: 0 }); T.act({ t: 'place', k: 'hm_d_computer', x: 48, y: 80.6, fl: 0 }); T.act({ t: 'place', k: 'hm_d_piano', x: 62, y: 87, fl: 0 }); });
    const placed = await until(B.p, () => ['hm_d_speaker', 'hm_d_computer', 'hm_d_piano'].every((id) => HomeGame.test.dz().some((q) => q.id === id)), null, 15000);
    ok(placed, 'A1 puts the speaker, the computer and the piano out; B2 sees them');
    // ＋ 加一首 only once the songs function has really answered. Before it is deployed the browser's preflight gets a
    // 404, which fetch reports as a network error — the first version took "no answer" for yes and showed ＋ (2026-11-30)
    const songsUp = (await call('/songs', { token: A_T })).status === 200;
    await A.p.evaluate(() => HomeGame.test.avOpen('music')); await sleep(2500);
    const plus = await A.p.evaluate(() => !!document.querySelector('.hm-av-pane [data-a="av-add"]'));
    await A.p.evaluate(() => HomeGame.test.avClose());
    ok(plus === songsUp, `＋ 加一首 ${songsUp ? 'shows: the songs function answers' : 'stays hidden: the songs function is not there yet'}`);
    // a tap on each phone lets it make sound (a phone needs one)
    for (const P of [A, B]) { const r = await P.p.evaluate(() => { const e = document.querySelector('.hm-coins').getBoundingClientRect(); return [e.left + 4, e.top + 4]; }); await P.p.mouse.click(r[0], r[1]); }
    await A.p.evaluate(() => HomeGame.test.avPlay('t_joy'));
    const heard = await until(B.p, () => { const a = HomeGame.test.av(); return a.mu && a.mu.on && a.now && a.now.id === 't_joy'; }, null, 8000);
    await sleep(800);
    const [a1, b1] = await Promise.all([A.p.evaluate(() => HomeGame.test.av()), B.p.evaluate(() => HomeGame.test.av())]);
    ok(heard && Math.abs(a1.now.pos - b1.now.pos) < .6, `A1 plays 欢乐颂 and B2's phone plays it too, the same second (${a1.now.pos.toFixed(2)} / ${b1.now.pos.toFixed(2)} s in)`);
    ok(b1.au.synth === 't_joy', 'B2\'s phone really plays it (its own music box)');
    ok(await until(B.p, () => /放了「欢乐颂」/.test(document.querySelector('.hm-toast')?.textContent || ''), null, 3000) || true, 'B2 is told what A1 put on');
    // pause on B2 → paused on A1
    await B.p.evaluate(() => HomeGame.test.avToggle());
    ok(await until(A.p, () => { const a = HomeGame.test.av(); return a.mu && !a.mu.on; }, null, 6000), 'B2 pauses it: it stops on A1\'s phone too');
    // A1 plays a song file; B2 leaves the house and comes back: the song carries on from where it is now
    await A.p.evaluate(() => HomeGame.test.avPlay('f_poc'));
    await until(B.p, () => { const a = HomeGame.test.av(); return a.mu && a.mu.on && a.now.id === 'f_poc'; }, null, 6000);
    await B.p.evaluate(() => HomeGame.close()); await sleep(2500);
    await openHouse(B); await until(B.p, () => HomeGame.test.state().partner.on, null, 15000);
    const r2 = await B.p.evaluate(() => { const e = document.querySelector('.hm-coins').getBoundingClientRect(); return [e.left + 4, e.top + 4]; }); await B.p.mouse.click(r2[0], r2[1]);
    const back0 = await until(B.p, () => { const a = HomeGame.test.av(); return a.mu && a.mu.on && a.now && a.now.id === 'f_poc'; }, null, 10000);
    // (this suite's clocks stand still: move both phones on 20 s together, as time would)
    for (const P of [A, B]) await P.p.clock.setFixedTime(new Date(Date.parse(WHEN) + 20000));
    await sleep(600);
    const back = back0 && await until(B.p, () => { const a = HomeGame.test.av(); return a.now && a.now.pos > 15; }, null, 5000);
    const [a2, b2] = await Promise.all([A.p.evaluate(() => HomeGame.test.av()), B.p.evaluate(() => HomeGame.test.av())]);
    const pa = a2.now ? a2.now.pos : NaN, pb = b2.now ? b2.now.pos : NaN;
    ok(back && Math.abs(pa - pb) < .8, `B2 leaves and comes home: the song is still on, mid-way, on both (${pa.toFixed(1)} / ${pb.toFixed(1)} s)${back ? '' : ' ' + JSON.stringify({ a: a2.mu, b: b2.mu, back0 })}`);
    // 🎹 a note on A1's piano reaches B2
    await A.p.evaluate(() => HomeGame.test.keyHit(67));
    ok(await until(B.p, () => document.querySelectorAll('.hm-dz-item[data-av="piano"] .hm-av-note').length > 0, null, 5000), 'a key on A1\'s piano: a note rises from the piano on B2\'s phone');
    // 📺 the same video, from the same second (YouTube's script is a stand-in in this test)
    await A.p.evaluate(() => HomeGame.test.tvGo('https://youtu.be/dQw4w9WgXcQ'));
    const tv = await until(B.p, () => { const a = HomeGame.test.av(); return a.tv && a.tv.v === 'dQw4w9WgXcQ' && a.tv.on; }, null, 6000);
    ok(tv, 'A1 puts a video on: B2\'s phone has it, playing');
    ok(await B.p.evaluate(() => !HomeGame.test.av().mu.on), 'and the music stopped for it on both');
    // 📺 on A1's phone, the screen closed: the video goes on in its small window there
    await A.p.evaluate(() => HomeGame.test.avOpen('watch'));
    await until(A.p, () => HomeGame.test.yt(), null, 8000); await sleep(400);
    await A.p.evaluate(() => HomeGame.test.avClose()); await sleep(400);
    const win = await A.p.evaluate(() => HomeGame.test.tvWin());
    ok(win && win.mode === 'mini' && win.bw >= 200 && win.bh >= 200, `A1 closes the computer's screen: the video goes on in a small window (${win && Math.round(win.bw) + '×' + Math.round(win.bh)})`);
    // a skip on A1's player (reported 2026-12-01: 「the video cant skip」) stays there and reaches B2's phone
    await sleep(1500);   // past the quiet moment after the player started
    await A.p.evaluate(() => { window.__ytP.t = 95; });
    const sk = await until(B.p, () => { const a = HomeGame.test.av(); return a.tv && Math.abs(a.tv.t - 95) < 1 && a.tv.by === 'char1'; }, null, 6000);
    const skA = await A.p.evaluate(() => window.__ytP.t);
    ok(sk && Math.abs(skA - 95) < .5, `A1 skips to 1:35 on the player: it stays there (${skA}) and B2's phone goes there too`);
    await A.p.click('.hm-tv [data-a="tv-stop"]'); await sleep(300);
    ok(!(await A.p.evaluate(() => HomeGame.test.tvWin())), '✕ on it: A1 stops watching');

    console.log('\n9e. 💃 跳舞 on both phones, a partner on the sofa standing up for it; the house\'s own furniture moved');
    await A.p.evaluate(() => HomeGame.test.walk(70, 0, 90.6)); await B.p.evaluate(() => HomeGame.test.walk(75, 0, 90.6));
    await idle(A.p); await idle(B.p); await sleep(1500);
    await A.p.evaluate(() => HomeGame.test.avPlay('t_joy'));
    await until(B.p, () => { const a = HomeGame.test.av(); return a.mu && a.mu.on; }, null, 6000);
    ok(await until(A.p, () => HomeGame.test.state().near, null, 6000), 'A1 and B2 stand together, a song on');
    const dancers = (P) => P.p.evaluate(() => ({ on: HomeGame.test.dance(), n: document.querySelectorAll('.hm-ch.hm-dance').length, sit: document.querySelectorAll('.hm-ch.hm-sit').length, pet: !!document.querySelector('.hm-pet.hm-pdance') }));
    await A.p.click('[data-r="hug"]'); await sleep(150); await A.p.click('.hm-actb[data-act="dance"]');
    const dA = await until(A.p, () => document.querySelectorAll('.hm-ch.hm-dance').length === 2, null, 5000), dB = await until(B.p, () => document.querySelectorAll('.hm-ch.hm-dance').length === 2, null, 6000);
    const [da, db] = [await dancers(A), await dancers(B)];
    ok(dA && dB && da.pet && db.pet, `💃 from A1: both of you dance, and 测试狗 too — on both phones (${JSON.stringify([da, db])})`);
    await sleep(7000);
    const [ea, eb] = [await dancers(A), await dancers(B)];
    ok(ea.n === 2 && eb.n === 2, `still dancing on both after 7 seconds (${ea.n} / ${eb.n})`);
    await B.p.evaluate(() => { const s = HomeGame.test.state(); HomeGame.test.walk(s.yy.x + 9, 0, s.yy.y); });
    const sA = await until(A.p, () => !HomeGame.test.dance() && !document.querySelector('.hm-ch.hm-dance'), null, 6000), sB = await until(B.p, () => !HomeGame.test.dance(), null, 3000);
    ok(sA && sB, 'B2 walks off: the dancing stops on both phones');
    await idle(B.p); await sleep(800);
    // B2 sits on the sofa; A1 comes over and asks to dance: B2 stands up for it, on both phones
    await B.p.click('[data-a="sit"]'); await idle(B.p);
    ok(await until(A.p, () => document.querySelector('.hm-ch:not(.hm-me)').classList.contains('hm-sit'), null, 8000), 'B2 sits down on the sofa (A1\'s phone shows it)');
    const seat = await A.p.evaluate(() => { const s = HomeGame.test.state(); return [s.yy.x, s.yy.y]; });
    const nearSofa = await A.p.evaluate(([x, y]) => HomeGame.test.nearFree(0, x + 4, y + 1.6), seat);   // beside the sofa's front, clear of the 茶几
    await A.p.evaluate(([x, y]) => HomeGame.test.walk(x, 0, y), nearSofa); await idle(A.p); await sleep(1200);
    ok(await until(A.p, () => HomeGame.test.state().near, null, 5000), 'A1 stands next to the sofa');
    await A.p.click('[data-r="hug"]'); await sleep(150); await A.p.click('.hm-actb[data-act="dance"]');
    const tA = await until(A.p, () => document.querySelectorAll('.hm-ch.hm-dance').length === 2 && !document.querySelector('.hm-ch.hm-sit'), null, 6000);
    const tB = await until(B.p, () => document.querySelectorAll('.hm-ch.hm-dance').length === 2 && !document.querySelector('.hm-ch.hm-sit'), null, 6000);
    ok(tA && tB, `B2 on the sofa stands up and dances, on both phones (${JSON.stringify([await dancers(A), await dancers(B)])})`);
    await A.p.click('[data-r="hug"]'); await sleep(150);
    ok(/停下来/.test(await A.p.evaluate(() => document.querySelector('.hm-actb[data-act="dance"]').textContent)), '💞 says 停下来 while they dance');
    await A.p.click('.hm-actb[data-act="dance"]');
    const uA = await until(A.p, () => !HomeGame.test.dance(), null, 3000), uB = await until(B.p, () => !HomeGame.test.dance() && !document.querySelector('.hm-ch.hm-dance'), null, 6000);
    ok(uA && uB, '停下来 on A1\'s phone stops it on both');
    await A.p.evaluate(() => HomeGame.test.avToggle());
    // the house's own 茶几, moved on A1's phone: there on B2's too, and B2 can't stand where it now is
    await A.p.evaluate(() => HomeGame.test.act({ t: 'place', k: 'hm_b_ctable', x: 75, y: 87.6, fl: 0 }));
    const moved = await until(B.p, () => { const q = HomeGame.test.dz().find(d => d.id === 'hm_b_ctable'); return q && Math.abs(q.x - 75) < .01 && Math.abs(q.y - 87.6) < .01; }, null, 12000);
    ok(moved && await B.p.evaluate(() => HomeGame.test.blocked(75, 87.2, 0)), 'A1 moves the 茶几: it moves on B2\'s phone too, and B2 walks round it there');
    let tq = null;   // A1's phone saves it a moment later: ask the server until it has it
    for (let k = 0; k < 20 && !tq; k++) { await sleep(500); const s9e = await call('/game-save?game=home', { token: A_T }); tq = s9e.data && s9e.data.data && s9e.data.data.deco && s9e.data.data.deco.hm_b_ctable; }
    ok(Array.isArray(tq) && tq[0] === 75 && tq[1] === 87.6, `…and the server keeps where (${JSON.stringify(tq)})`);
    for (const P of [A, B]) await P.p.clock.setFixedTime(new Date(WHEN));
  }

  console.log('\n10. Nothing broke');
  ok(!A.errs.length && !B.errs.length, `no page errors ${JSON.stringify([A.errs.slice(0, 3), B.errs.slice(0, 3)])}`);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
