// Part 1 of the 12-05 whole-system check: the everyday screens' bugs, each replayed so it can't come back.
//   node tools/part1-test.js          (serve the repo on :8765 first, or APP_URL=http://localhost:PORT/index.html)
//   ONLY=shop,lost,password,settings,session,offline,escape,checkin   runs those sections
// Two ways in: demo mode (localStorage), and a MOCKED backend — every supabase.co request is answered inside the
// browser from a little server kept in this file, so nothing reaches the live site. The mock behaves like the
// functions after the 12-05 fixes (entries keeps one row per client id).
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), want = (s) => !ONLY.length || ONLY.includes(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };

const CFG = { configured: true, mode: 'reward', rewardTarget: 100, punishThreshold: -80, startDate: '2024-12-24', char1Name: 'CS', char2Name: 'YY', charImg1: '', charImg2: '', goalName: '', goalIcon: '', goalTarget: 0, petName: '', petSpecies: '', petEquipped: '', petExp: 0, petBase: 0, wx1: '', wx2: '', birthday1: '', birthday2: '' };

// The app signed in as CS against a mock server. `lose` names requests whose answer is lost ONCE after the server acted.
async function mocked(browser, { csPts = 20, lose = {}, dead = false, offline = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore' });
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  await p.clock.setFixedTime(new Date('2026-12-05T10:30:00+08:00'));
  const srv = p.srv = {
    entries: [
      { id: 'a1', catId: 'c1', catName: '陪伴', icon: '💑', pts: csPts, desc: '', charId: 'char1', month: '2026-12', date: '2026-12-04', settled: false },
      { id: 'b1', catId: 'c1', catName: '陪伴', icon: '💑', pts: 150, desc: '', charId: 'char2', month: '2026-12', date: '2026-12-04', settled: false }],
    cfg: { ...CFG }, calls: {}, bodies: {}, password: 'old-pass', lose: { ...lose }, dead, offline, bag: 0 };
  const score = (c) => srv.entries.filter((e) => e.charId === c).reduce((n, e) => n + e.pts, 0);
  srv.score = score;
  await p.route(/open-meteo/, (r) => r.abort());
  await p.route(/supabase\.co/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    const fn = u.pathname.includes('/functions/v1/') ? u.pathname.split('/functions/v1/')[1] : u.pathname;
    const key = fn + ':' + req.method(); srv.calls[key] = (srv.calls[key] || 0) + 1;
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch (e) { return {}; } })();
    (srv.bodies[key] = srv.bodies[key] || []).push(body);
    const J = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    const lost = (k) => { if (srv.lose[k]) { srv.lose[k] = false; return true; } return false; };
    if (srv.offline) return route.abort('internetdisconnected');
    if (/\/auth\/v1\/token/.test(u.pathname)) return srv.dead ? J({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400) : J({ access_token: 'at2', refresh_token: 'rt2' });
    if (srv.dead && fn !== 'auth-login') return J({ error: 'Unauthorized' }, 401);
    if (fn === 'config' && req.method() === 'GET') return J(srv.cfg);
    if (fn === 'config' && req.method() === 'PUT') { Object.assign(srv.cfg, body); return J({ success: true }); }
    if (fn === 'categories') return J([{ id: 'c1', icon: '💑', name: '陪伴', pts: 10, active: true }]);
    if (fn === 'entries' && req.method() === 'GET') return J(srv.entries);
    if (fn === 'entries' && req.method() === 'POST') {
      // after the 12-05 fix: one row per client id, a resend gets the same row back
      const had = body.id && srv.entries.find((e) => e.clientId === body.id);
      const id = had ? had.id : 'srv' + (srv.entries.length + 1);
      if (!had) srv.entries.push({ id, clientId: body.id, catId: body.catId, catName: body.catName, icon: body.icon, pts: +body.pts, desc: body.desc || '', charId: body.charId, month: body.date.slice(0, 7), date: body.date, settled: false });
      if (lost('entries')) return route.abort('connectionreset');
      return J({ id, success: true }, 201);
    }
    if (fn === 'shop') return J([{ id: 's1', icon: '🧋', name: '奶茶', desc: '', ptsCost: 100, active: true }]);
    if (fn.startsWith('shop-buy')) {
      const cur = score('char1');   // the session is CS: the real function charges caller.charId
      if (cur < 100) return J({ error: 'insufficient_points', currentScore: cur, required: 100 }, 400);
      srv.entries.push({ id: 'buy' + srv.entries.length, catId: null, catName: '🛒 商店兑换', icon: '🧋', pts: -100, desc: '兑换：奶茶', charId: 'char1', month: '2026-12', date: '2026-12-05', settled: false });
      srv.bag++;
      if (lost('buy')) return route.abort('connectionreset');
      return J({ success: true, bagItemId: 'bag' + srv.bag, newScore: cur - 100 }, 201);
    }
    if (fn === 'bag') return J(Array.from({ length: srv.bag }, (_, i) => ({ id: 'bag' + (i + 1), itemName: '奶茶', itemIcon: '🧋', status: 'unused', date: '2026-12-05' })));
    if (fn === 'auth-password') {
      if (body.currentPassword !== srv.password) return J({ error: '当前密码错误' }, 403);
      srv.password = body.newPassword;
      if (lost('password')) return route.abort('connectionreset');
      return J({ success: true, accessToken: 'fresh-at', refreshToken: 'fresh-rt' });
    }
    if (fn === 'auth-login') return body.password === srv.password ? J({ apiKey: 'login-at', refreshToken: 'login-rt', matchId: 'm1', charId: 'char1', paired: true }) : J({ error: '密码错误' }, 401);
    if (/^(rewards|punishments|history|letters|photos|bag-history|songs)/.test(fn)) return J([]);
    if (/^(game-save|surprise|anniv-note)/.test(fn)) return J({});
    return J({});
  });
  await p.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.clear();
    localStorage.setItem('sn_api_key', 'old-at'); localStorage.setItem('sn_refresh', 'old-rt');
    localStorage.setItem('sn_char', 'char1'); localStorage.setItem('sn_match', 'm1'); localStorage.setItem('sn_username', 'CS');
    localStorage.setItem('sn_charname1', 'CS'); localStorage.setItem('sn_charname2', 'YY');
    localStorage.setItem('decor_seen', '["x"]'); localStorage.setItem('hm_welcomed', '1');
    sessionStorage.setItem('seeded', '1');
  });
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.selectChar);
  await sleep(2500);   // boot's saved-session load against the mock
  await p.evaluate(() => { document.getElementById('start-page')?.remove(); document.getElementById('setup-overlay')?.classList.add('hidden'); });
  return { p, ctx, srv };
}
const toast = (p) => p.evaluate(() => document.querySelector('.toast')?.textContent || '');

// Demo mode with a seeded couple.
const DEMO = (extra = {}) => ({
  mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries: {}, history: [], archive: [], photos: [], letters: [],
  goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '', petSpecies: '', petExp: 0, petBase: 0, petEquipped: '',
  wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24', birthday1: '', birthday2: '',
  categories: [{ id: 'c1', icon: '💑', name: '陪伴时光', pts: 10, active: true }], rewards: [], punishments: [], decorOwned: [], surprises: [], gameSaves: {}, ...extra });
async function demo(browser, data, when) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore' });
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  await p.clock.setFixedTime(new Date(when + '+08:00'));
  await p.route(/open-meteo|supabase\.co/, (r) => r.abort());
  await p.addInitScript((d) => { if (sessionStorage.getItem('seeded')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d)); localStorage.setItem('decor_seen', '["x"]'); localStorage.setItem('hm_welcomed', '1'); sessionStorage.setItem('seeded', '1'); }, data);
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove());
  await p.evaluate(() => App.demoMode()); await sleep(1000);
  return { p, ctx };
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });

  if (want('shop')) {
    console.log('\n1. 商店 shows and charges the person logged in, whoever the whose-points switch is on (§6)');
    { const { p, ctx } = await mocked(browser, { csPts: 20 });
      await p.evaluate(() => App.selectChar('char2'));   // CS taps YY's portrait to add points for her
      await p.evaluate(() => App.nav('shop')); await sleep(800);
      const banner = await p.evaluate(() => document.getElementById('shop-score-num')?.textContent);
      const dis = await p.evaluate(() => document.querySelector('.shop-item-buy')?.disabled);
      ok(banner === '20' && dis === true, `CS has 20, YY 150, switch on YY: the shop shows ${banner} and 兑换 is ${dis ? 'off' : 'ON'}`);
      await ctx.close(); }
    { const { p, ctx, srv } = await mocked(browser, { csPts: 120 });
      await p.evaluate(() => App.selectChar('char2'));
      await p.evaluate(() => App.nav('shop')); await sleep(800);
      await p.evaluate(() => App.openBuySheet('s1')); await p.evaluate(() => App.confirmBuy()); await sleep(1500);
      const banner = await p.evaluate(() => document.getElementById('shop-score-num')?.textContent);
      const b = await p.evaluate(() => ({ c1: document.getElementById('char1-score-badge')?.textContent || '', c2: document.getElementById('char2-score-badge')?.textContent || '' }));
      ok(banner === '20' && srv.score('char1') === 20, `CS 120 buys a 100 item: the shop shows ${banner}, the server has CS at ${srv.score('char1')}`);
      ok(/150/.test(b.c2) && /20/.test(b.c1), `…and 首页's badges agree after the purchase is read back: CS ${b.c1.trim()} · YY ${b.c2.trim()}`);
      ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
      await ctx.close(); }
  }

  if (want('lost')) {
    console.log('\n2. An answer lost on the way back (wifi → 4G) never stores one tap twice');
    { const { p, ctx, srv } = await mocked(browser, { lose: { entries: true } });
      await p.evaluate(() => App.quickEntry('c1')); await sleep(3000);
      const rows = srv.entries.filter((e) => e.id.startsWith('srv')).length;
      const body = (srv.bodies['entries:POST'] || [])[0] || {};
      ok(srv.calls['entries:POST'] === 2 && rows === 1, `a tile tapped once: sent ${srv.calls['entries:POST']}× (resent after the lost answer), ${rows} row on the server`);
      ok(/^e\d/.test(String(body.id || '')), `…because every entry carries the phone's own id for the server to keep one row by (${body.id})`);
      await ctx.close(); }
    { const { p, ctx, srv } = await mocked(browser, { csPts: 250, lose: { buy: true } });
      await p.evaluate(() => App.nav('shop')); await sleep(800);
      await p.evaluate(() => App.openBuySheet('s1')); await p.evaluate(() => App.confirmBuy()); await sleep(1500);
      const t = await toast(p), tab = await p.evaluate(() => document.querySelector('#shop-tab-bag, [data-tab="bag"]')?.className || '');
      ok(srv.calls['shop-buy:POST'] === 1 && srv.bag === 1, `兑换 with its answer lost: sent once (${srv.calls['shop-buy:POST']}), one item in the bag (${srv.bag})`);
      ok(/背包/.test(t), `…and it says to look in the bag before buying again: 「${t}」`);
      await ctx.close(); }
  }

  if (want('password')) {
    console.log('\n3. A password change whose answer is lost is never sent twice, and still ends signed in');
    const { p, ctx, srv } = await mocked(browser, { lose: { password: true } });
    await p.evaluate(() => App.showSettings()); await sleep(300);
    await p.fill('#cfg-pw-current', 'old-pass'); await p.fill('#cfg-pw-new', 'new-pass1'); await p.fill('#cfg-pw-confirm', 'new-pass1');
    await p.evaluate(() => App.changePassword()); await sleep(2500);
    const msg = await p.evaluate(() => document.getElementById('cfg-pw-msg')?.textContent || '');
    const tok = await p.evaluate(() => localStorage.getItem('sn_api_key'));
    ok(srv.calls['auth-password:PUT'] === 1 && srv.password === 'new-pass1', `sent once (${srv.calls['auth-password:PUT']}), the server has the new password`);
    ok(tok === 'login-at' && !/不对/.test(msg), `…no 「当前密码不对」 (${msg || 'no message'}); the app signed in with the new one (${tok})`);
    ok(/密码已更新/.test(await toast(p)), `…and says 「${await toast(p)}」`);
    await ctx.close();
  }

  if (want('settings')) {
    console.log('\n4. 设置 › 保存 sends only what was changed, so an old copy never undoes the partner');
    const { p, ctx, srv } = await mocked(browser);
    srv.cfg.mode = 'punishment'; srv.cfg.startDate = '2024-12-25'; srv.cfg.birthday2 = '11-01';   // the partner, meanwhile
    await p.evaluate(() => App.showSettings()); await sleep(300);
    await p.fill('#cfg-name1', 'CS2');
    await p.evaluate(() => App.saveConfig()); await sleep(800);
    const sent = (srv.bodies['config:PUT'] || []).slice(-1)[0] || {};
    ok(Object.keys(sent).join() === 'charName1' && sent.charName1 === 'CS2', `this phone's form was days old; it sent only ${JSON.stringify(sent)}`);
    ok(srv.cfg.mode === 'punishment' && srv.cfg.startDate === '2024-12-25' && srv.cfg.birthday2 === '11-01', 'the partner\'s mode, start date and birthday are still there');
    // a save that fails changes nothing on screen
    srv.offline = true;
    await p.evaluate(() => App.showSettings()); await sleep(300);
    await p.fill('#cfg-name1', 'CS3');
    await p.evaluate(() => App.saveConfig()).catch(() => {}); await sleep(2500);   // (the old app threw here: nothing on screen)
    const t = await toast(p), open = await p.evaluate(() => document.getElementById('modal-settings')?.classList.contains('open'));
    ok(/没保存/.test(t) && open, `offline: 「${t}」 and the form stays open to try again`);
    srv.offline = false;
    await ctx.close();
  }

  if (want('session')) {
    console.log('\n5. A session revoked by a password change on another device goes back to sign-in, and says why');
    const { p, ctx, srv } = await mocked(browser);
    srv.dead = true;
    await p.evaluate(() => App.quickEntry('c1')); await sleep(1200);
    const t = await toast(p);
    await sleep(2500);   // the reload
    const err = await p.evaluate(() => document.getElementById('sn-login-err')?.textContent || '');
    const left = await p.evaluate(() => ({ key: localStorage.getItem('sn_api_key'), user: localStorage.getItem('sn_username') }));
    ok(/另一台设备/.test(t), `the tap says 「${t}」`);
    ok(!left.key && left.user === 'CS' && /另一台设备/.test(err), `…then sign-in: the dead session is gone, the username kept, and the form says 「${err}」`);
    await ctx.close();
  }

  if (want('offline')) {
    console.log('\n6. Opening the app with no signal keeps you signed in for the next open');
    const { p, ctx } = await mocked(browser, { offline: true });
    const left = await p.evaluate(() => ({ key: localStorage.getItem('sn_api_key'), user: localStorage.getItem('sn_username') }));
    ok(left.key === 'old-at' && left.user === 'CS', `no network at boot: the saved session is still there (${left.key}, ${left.user})`);
    await ctx.close();
  }

  if (want('escape')) {
    console.log('\n7. What the couple typed is shown as text, never as HTML (names, rewards, history, shop)');
    const BAD = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
    const data = DEMO({
      charName2: 'YY<i class="pwn">x</i>' + BAD,
      entries: { '2026-11': [{ id: 'e1', catId: 'c1', catName: '陪伴时光', icon: '💑', pts: 10, desc: '', date: '2026-11-24', charId: 'char2', month: '2026-11' },
        { id: 'ck2', catId: '', catName: '📅 每日签到', icon: '📅', pts: 2, desc: '每日签到', date: '2026-11-25', charId: 'char2', month: '2026-11' }],
        '2026-10': [{ id: 'o1', catId: 'c1', catName: '陪伴时光', icon: '💑', pts: 200, desc: '', date: '2026-10-30', charId: 'char2', month: '2026-10' }] },
      history: [{ month: '2026-09', mode: 'reward', char1Pts: 120, char2Pts: 98, result1: '约会<u class="pwn">x</u>', result2: '小零食', settledAt: '2026-09-30T22:00:00' }],
      categories: [{ id: 'c1', icon: '<b class="pwn">i</b>', name: '陪伴时光', pts: 10, active: true }],
      rewards: [{ id: 'r1', icon: '🍦', name: '看<b class="pwn">Avatar</b>', desc: '描述<s class="pwn">x</s>', minPts: 30 }],
      punishments: [{ id: 'p1', icon: '🧹', name: '洗<b class="pwn">碗</b>', desc: '', minPts: 30 }] });
    const { p, ctx } = await demo(browser, data, '2026-11-25T10:30:00');
    const seen = {};
    const look = async (k) => { seen[k] = await p.evaluate(() => document.querySelectorAll('.pwn').length); };
    await look('首页');
    await p.evaluate(() => App.openCheckin()); await sleep(300); await look('签到');
    await p.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach((m) => m.classList.remove('open')));
    await p.evaluate(() => App.nav('points')); await sleep(400); await look('本月记录');
    await p.evaluate(() => App.showTables()); await sleep(500); await look('奖惩表');
    await p.evaluate(() => App.showHistory()); await sleep(500); await look('历史');
    await p.evaluate(() => App.openSettleModal()); await sleep(400); await look('结算');
    await p.evaluate(() => App.openManage && App.openManage('category')); await sleep(300); await look('管理');
    const xss = await p.evaluate(() => window.__xss || 0);
    ok(Object.values(seen).every((n) => n === 0) && !xss, `no typed tag became HTML anywhere (${Object.entries(seen).map(([k, n]) => k + ' ' + n).join(' · ')}), no script ran (${xss})`);
    const shown = await p.evaluate(() => document.body.innerText.includes('看<b class="pwn">Avatar</b>') || document.body.innerText.includes('YY<i class="pwn">x</i>'));
    ok(shown, '…the text itself is shown as typed');
    await ctx.close();
  }

  if (want('checkin')) {
    console.log('\n8. 签到 pays once a day, and the streak lives on, through a 月末结算');
    const data = DEMO({ entries: { '2026-11': [
      { id: 'ck0', catId: '', catName: '📅 每日签到', icon: '📅', pts: 2, desc: '每日签到', date: '2026-11-29', charId: 'char1', month: '2026-11' },
      { id: 'ck1', catId: '', catName: '📅 每日签到', icon: '📅', pts: 2, desc: '每日签到', date: '2026-11-30', charId: 'char1', month: '2026-11' },
      { id: 'e1', catId: 'c1', catName: '陪伴时光', icon: '💑', pts: 10, desc: '', date: '2026-11-29', charId: 'char1', month: '2026-11' }] } });
    const { p, ctx } = await demo(browser, data, '2026-11-30T22:00:00');
    const count = () => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('love_score_data')); return [...Object.values(d.entries).flat(), ...(d.archive || [])].filter((e) => e.catName === '📅 每日签到' && e.charId === 'char1' && e.date === '2026-11-30').length; });
    await p.evaluate(() => App.openSettleModal()); await sleep(300);
    await p.evaluate(() => App.confirmSettle()); await sleep(1200);
    await p.evaluate(() => App.doCheckin('char1')); await sleep(800);
    const n = await count();
    ok(n === 1, `checked in, settled the month, tapped 签到 again: ${n} check-in for the day`);
    await p.evaluate(() => App.openCheckin()); await sleep(300);
    const streak = await p.evaluate(() => (document.querySelector('#modal-checkin .checkin-stat-num.streak')?.textContent || '').match(/(\d+)/)?.[1] || '');
    ok(streak === '2', `…and the streak still counts the days before the settle (连续 ${streak || '?'} 天)`);
    ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    await ctx.close();
  }

  if (want('confirm')) {
    console.log('\n9. 切换模式 asks first, and the dialog\'s two buttons share the row (取消 was squeezed to 「取 / 消」)');
    const { p, ctx } = await demo(browser, DEMO({}), '2026-12-05T14:00:00');
    await p.evaluate(() => { App.toggleMode(); }); await sleep(400);
    const dlg = await p.evaluate(() => {
      const m = document.getElementById('modal-confirm'), b = [...m.querySelectorAll('.modal-actions button')].map((e) => Math.round(e.getBoundingClientRect().width));
      return { open: m.classList.contains('open'), msg: document.getElementById('confirm-message').textContent, b };
    });
    ok(dlg.open && /惩罚模式/.test(dlg.msg) && /对方的手机/.test(dlg.msg), `switching mode asks first: 「${dlg.msg.replace(/\n/g, ' / ')}」`);
    ok(dlg.b.length === 2 && Math.min(...dlg.b) > 120 && Math.abs(dlg.b[0] - dlg.b[1]) < 12, `…取消 and 确认 are the same width (${dlg.b.join(' / ')} px)`);
    await p.evaluate(() => App.resolveConfirm(false)); await sleep(300);
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).mode);
    ok(kept === 'reward', `取消 leaves the mode as it was (${kept})`);
    ok(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
