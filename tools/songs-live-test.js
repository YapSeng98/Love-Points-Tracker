// 我们的家 ＋ 加一首 in a real browser, on the live backend: what a phone does, end to end.
// supabase/test-songs.mjs attacks the function from node; this one goes through the app, because a browser is not
// node (§9.06): the PUT to Storage's signed upload URL and the download of the signed URL are cross-origin requests
// that only a browser checks. Serve the repo on :8765 first (or APP_URL=…), then:  node tools/songs-live-test.js
// BROWSER=webkit runs both phones in WebKit (the iPhone's engine).
// Leaves a throwaway couple behind (t…_sg1 / t…_sg2): node supabase/cleanup-test-accounts.mjs afterwards.

const { chromium, webkit } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const WEBKIT = process.env.BROWSER === 'webkit';   // BROWSER=webkit: the iPhone's engine
function launch() {
  if (!WEBKIT) return chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const fs = require('fs'), path = require('path'), os = require('os');
  const dir = path.join(os.homedir(), 'Library/Caches/ms-playwright'), wk = fs.readdirSync(dir).find((d) => d.startsWith('webkit-'));
  return webkit.launch({ executablePath: path.join(dir, wk, 'pw_run.sh') });
}
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const BASE = 'https://yvllstktmjoedfsgojgs.supabase.co', FN = `${BASE}/functions/v1`;
const KEY = 'sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB';   // the public key app.js ships with
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);   // Singapore's date
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (p, fn, arg, ms = 8000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
async function call(path, { method = 'GET', token, body } = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${FN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, data: d };
}
// a real, playable WAV: a soft tone of `sec` seconds (sec 52 ≈ 4.5 MB, the size of the song in the report)
function wav(sec, rate = 44100) {
  const n = Math.round(sec * rate), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 440) * 6000), 44 + i * 2);
  return b;
}
async function phone(browser, user, { w = 390, h = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2, ...(WEBKIT ? { isMobile: false } : {}) });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/open-meteo|Failed to load resource|fonts\.g|ERR_CONNECTION|409/.test(m.text())) errs.push(m.text()); });
  await p.route(/open-meteo/, (r) => r.abort());
  await p.addInitScript(() => { try { localStorage.setItem('hm_hinted', '1'); } catch (e) {} });
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.connect);
  await p.evaluate(() => { document.getElementById('start-page')?.remove(); document.getElementById('setup-overlay')?.classList.remove('hidden'); });
  await p.fill('#sn-username', user); await p.fill('#sn-password', 'Pass123!');
  await p.click('#sn-connect-btn');
  await p.waitForFunction(() => document.getElementById('setup-overlay')?.classList.contains('hidden'), null, { timeout: 45000 });
  await p.evaluate(() => { document.getElementById('anv-root') && App.closeAnniversary && App.closeAnniversary(); });
  await p.evaluate(() => App.openHome());
  await until(p, () => !!(window.HomeGame && HomeGame.test.state()), null, 20000); await sleep(600);
  return { p, ctx, errs };
}
const tap = async (p) => { const r = await p.evaluate(() => { const e = document.querySelector('.hm-coins').getBoundingClientRect(); return [e.left + 4, e.top + 4]; }); await p.mouse.click(r[0], r[1]); };
const rows = (p) => p.evaluate(() => [...document.querySelectorAll('.hm-av-pane [data-song^="u_"]')].map((b) => ({ id: b.dataset.song, t: b.querySelector('b').textContent })));

(async () => {
  const s = Date.now(), u1 = `t${s}_sg1`, u2 = `t${s}_sg2`;
  const r1 = await call('/auth-register', { method: 'POST', body: { username: u1, password: 'Pass123!', charId: 'char1' } });
  const r2 = await call('/auth-register', { method: 'POST', body: { username: u2, password: 'Pass123!', charId: 'char2', pairCode: r1.data.pairCode } });
  ok(r1.data.matchId && r1.data.matchId === r2.data.matchId, `throwaway couple ${u1} / ${u2}`);
  const A_T = r1.data.accessToken;
  await call('/config', { method: 'PUT', token: A_T, body: { charName1: 'A1', charName2: 'B2', petSpecies: 'dog', petName: '测试狗', petBase: 0, startDate: '2024-12-24' } });
  for (const id of ['hm_d_speaker', 'hm_d_computer']) await call('/decor-buy', { method: 'POST', token: A_T, body: { itemId: id, itemName: id, itemIcon: '🔊', price: 0, charId: 'char1', date: TODAY, month: TODAY.slice(0, 7) } });

  const browser = await launch();
  const A = await phone(browser, u1), B = await phone(browser, u2, { w: 430, h: 932 });
  for (const P of [A, B]) await P.p.evaluate(() => HomeGame.test.refreshOwned()); await sleep(1200);
  await A.p.evaluate(() => { const T = HomeGame.test; T.act({ t: 'place', k: 'hm_d_speaker', x: 70, y: 80.4, fl: 0 }); T.act({ t: 'place', k: 'hm_d_computer', x: 48, y: 80.6, fl: 0 }); });
  ok(await until(B.p, () => ['hm_d_speaker', 'hm_d_computer'].every((id) => HomeGame.test.dz().some((q) => q.id === id)), null, 15000), 'the speaker and the computer are out on both phones');
  for (const P of [A, B]) await tap(P.p);

  console.log('\n1. ＋ 加一首 is there, now that the songs function answers');
  await A.p.evaluate(() => HomeGame.test.avOpen('music'));
  ok(await until(A.p, () => !!document.querySelector('.hm-av-pane [data-a="av-add"]'), null, 10000), '＋ 加一首 shows on the computer\'s screen');

  console.log('\n2. A song the size of the one in the report (4.5 MB), picked and uploaded the way a person does it');
  const file = { name: 'gem-测试歌-free-to-be-you.wav', mimeType: 'audio/wav', buffer: wav(52) };
  const [fc] = await Promise.all([A.p.waitForEvent('filechooser', { timeout: 10000 }), A.p.click('.hm-av-pane [data-a="av-add"]')]);
  await fc.setFiles(file);
  ok(await until(A.p, () => !!document.querySelector('.hm-av-upf [data-r2="uptitle"]'), null, 10000), 'the form opens with the file\'s length and size');
  const meta = await A.p.evaluate(() => ({ title: document.querySelector('[data-r2="uptitle"]').value, info: document.querySelector('.hm-av-upf small').textContent }));
  ok(meta.title === 'gem-测试歌-free-to-be-you' && /0:52/.test(meta.info) && /4\.\d MB/.test(meta.info), `title from the file name, ${meta.info}`);
  await A.p.fill('[data-r2="uptitle"]', '测试歌 · 自由');
  const pcts = [];
  await A.p.exposeFunction('__pct', (t) => pcts.push(t));
  await A.p.evaluate(() => { const o = new MutationObserver(() => { const s = document.querySelector('.hm-av-upf small'); if (s) window.__pct(s.textContent); }); o.observe(document.querySelector('.hm-av-pane'), { subtree: true, childList: true, characterData: true }); });
  await A.p.click('[data-a="av-upgo"]');
  const added = await until(A.p, () => [...document.querySelectorAll('.hm-av-pane [data-song^="u_"] b')].some((b) => b.textContent === '测试歌 · 自由'), null, 60000);
  const err = await A.p.evaluate(() => document.querySelector('.hm-av-uperr')?.textContent || '');
  ok(added && !err, `it goes in and is in the list${err ? ' — error: ' + err : ''}`);
  ok(pcts.some((t) => /%/.test(t)), `the upload shows its progress (${[...new Set(pcts)].slice(-3).join(' / ')})`);
  ok(await until(A.p, () => { const m = document.querySelector('.hm-av-say'); return !!m && !m.hidden && /加好了/.test(m.textContent); }, null, 5000), 'A1 is told it was added, on the computer\'s screen');
  const [mine] = await rows(A.p);

  console.log('\n3. On the partner\'s phone, at once');
  await B.p.evaluate(() => HomeGame.test.avOpen('music'));
  ok(await until(B.p, (id) => !!document.querySelector(`.hm-av-pane [data-song="${id}"]`), mine && mine.id, 15000), 'B2 sees 「测试歌 · 自由」 in the list');
  await B.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  ok(await B.p.evaluate((id) => !document.querySelector(`.hm-av-pane [data-del="${id.slice(2)}"]`) && !!document.querySelector(`.hm-av-pane [data-ren="${id}"]`), mine.id), 'in ✏️ 编辑歌单, B2 can rename A1\'s song but has no 🗑 for it');
  await B.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  await B.p.click(`.hm-av-pane [data-song="${mine.id}"]`);
  const played = await until(B.p, (id) => { const a = HomeGame.test.av(); return a.now && a.now.id === id && a.au.url && /^blob:/.test(a.au.url) && a.au.paused === false; }, mine.id, 30000);
  const bav = await B.p.evaluate(() => HomeGame.test.av());
  ok(played, `B2 taps it: downloaded once and played from the phone (${bav.au.url ? bav.au.url.slice(0, 5) : 'no url'}, ${bav.now ? bav.now.pos.toFixed(1) : '-'} s in)`);
  ok(await until(A.p, (id) => { const a = HomeGame.test.av(); return a.now && a.now.id === id && a.mu.on; }, mine.id, 10000), 'A1\'s phone plays the same song');
  const cached = await B.p.evaluate(async () => (await (await caches.open('hm-songs-v1')).keys()).length);
  ok(cached === 1, 'B2 keeps the file, so it is not downloaded again');

  console.log('\n4. Deleting it');
  await A.p.evaluate(() => HomeGame.test.avToggle()); await sleep(500);
  await A.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  await A.p.click(`.hm-av-pane [data-del="${mine.id.slice(2)}"]`); await sleep(300);
  ok(/再点一次 🗑 就删掉/.test(await A.p.evaluate(() => (document.querySelector('.hm-av-say') || {}).textContent || '')), 'the first 🗑 asks for a second tap, on the screen');
  await A.p.click(`.hm-av-pane [data-del="${mine.id.slice(2)}"]`);
  ok(await until(A.p, (id) => !document.querySelector(`.hm-av-pane [data-chk="${id}"]`), mine.id, 15000), 'A1 taps 🗑 twice in ✏️ 编辑歌单: it is gone');
  await A.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  ok(await until(B.p, (id) => !document.querySelector(`.hm-av-pane [data-song="${id}"]`), mine.id, 15000), '…and gone on B2\'s phone');
  const left = await call('/songs', { token: A_T });
  ok(left.status === 200 && Array.isArray(left.data) && left.data.length === 0, 'the server holds none');

  console.log('\n5. 我们的歌单: one checklist both phones share, and names of your own');
  const say = (p) => p.evaluate(() => { const m = document.querySelector('.hm-av-say'); return m && !m.hidden ? m.textContent : ''; });
  await A.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  await A.p.click('.hm-av-pane [data-chk="f_hbd"]');
  ok(await until(B.p, () => !HomeGame.test.av().list.includes('f_hbd') && !document.querySelector('.hm-av-pane [data-song="f_hbd"]'), null, 8000), 'A1 unticks 生日快乐: it leaves B2\'s list too');
  ok(/A1 把「生日快乐」拿出了歌单/.test(await say(B.p)), `B2 is told, on the screen: 「${await say(B.p)}」`);
  await A.p.click('.hm-av-pane [data-ren="f_rhw"]'); await sleep(200);
  await A.p.fill('.hm-av-pane [data-r2="rename"]', '等你的歌'); await A.p.keyboard.press('Enter');
  ok(await until(B.p, () => (document.querySelector('.hm-av-pane [data-song="f_rhw"] b') || {}).textContent === '等你的歌', null, 8000), 'A1 renames Right Here Waiting: B2\'s list says 「等你的歌」');
  ok(await until(B.p, () => /改名叫「等你的歌」/.test((document.querySelector('.hm-av-say') || {}).textContent || ''), null, 3000), 'B2 is told the new name');
  await B.p.click('.hm-av-pane [data-a="av-edit"]'); await sleep(250);
  ok(await B.p.evaluate(() => document.querySelector('.hm-av-pane [data-chk="f_hbd"]').getAttribute('aria-checked') === 'false' && /原名 Right Here Waiting/.test(document.querySelector('.hm-av-pane [data-chk="f_rhw"]').textContent)), 'B2\'s editor shows the same ticks and names');
  await B.p.click('.hm-av-pane [data-all="box"]');
  ok(await until(A.p, () => !HomeGame.test.av().list.some((id) => id.startsWith('t_')), null, 8000), 'B2 takes the whole 八音盒 off: gone from A1\'s list too');
  const next = await Promise.all([A.p, B.p].map((q) => q.evaluate(() => [HomeGame.test.songAfter('f_aty', 'list', 1), HomeGame.test.songAfter('f_poc', 'list', 1), HomeGame.test.av().list.join()])));
  ok(next[0].join('|') === next[1].join('|') && next[0][0] === 'f_poc' && next[0][1] === 'f_rhw', `both phones play the same next song (${next[0].join(' · ')})`);
  ok(await until(A.p, () => { const s = HomeGame.test.plSaved(); return !!s && s.off.includes('f_hbd') && s.off.includes('t_star') && s.n.f_rhw === '等你的歌'; }, null, 10000), 'it is saved with the house');
  const srv = await call('/game-save?game=home', { token: A_T });
  const pl = srv.data && srv.data.data && srv.data.data.pl;
  ok(!!pl && pl.off.includes('f_hbd') && pl.off.includes('t_joy') && pl.n.f_rhw === '等你的歌', 'and on the server, so a phone that opens later sees it too');
  // a third phone (A1 again, on an iPad) opening now: the same list
  const A2 = await phone(browser, u1, { w: 820, h: 1180 });
  await A2.p.evaluate(() => HomeGame.test.avOpen('music')); await sleep(800);
  const l3 = await A2.p.evaluate(() => [...document.querySelectorAll('.hm-av-pane [data-song]')].map((b) => b.querySelector('b').textContent));
  ok(l3.join('|') === '等你的歌|A Thousand Years|Pochacco 小曲', `opened later on another device: the same list (${l3.join(' / ')})`);
  await A2.ctx.close();
  // put it back
  await B.p.click('.hm-av-pane [data-all="box"]'); await sleep(300);
  await B.p.click('.hm-av-pane [data-chk="f_hbd"]'); await sleep(300);
  await B.p.click('.hm-av-pane [data-ren="f_rhw"]'); await sleep(200); await B.p.click('.hm-av-pane [data-a="av-renreset"]');
  ok(await until(A.p, () => { const a = HomeGame.test.av().list; return a.length === 10 && (document.querySelector('.hm-av-pane [data-chk="f_rhw"] b') || {}).textContent === 'Right Here Waiting'; }, null, 8000), 'B2 puts it all back: A1 sees ten songs and the old name');

  ok(!A.errs.length && !B.errs.length, 'no page errors ' + JSON.stringify([A.errs, B.errs]));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
