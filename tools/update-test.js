// 🔄 A new version reaches a phone that is already open, by itself (CLAUDE.md §7.44, v-112; asked 2026-12-01:
// 「make sure everything is auto update and auto show without anything manual」).
// The repo is served the way GitHub Pages serves it — max-age=600, an ETag, byte ranges — with app.js swapped for
// versions put out while the page is open. Chrome and WebKit (the iPhone's and iPad's engine):
//   node tools/update-test.js            (ONLY=demo or ONLY=live; the live part logs a throwaway couple in)
//
// - nothing new, the same version re-saved, an older version: no reload
// - a game open, a text box in use, a tap a moment ago: it waits; the game closed → it reloads by itself
// - it reloads back into the same tab, with no start page and no 继续, and says 「已更新到 …」
// - the 10-minute check (shortened here) and coming back to the app both find it
// - signed in on the live backend: back in, signed in, without the password
// - a fresh open still shows the start page; off on any other site unless asked

const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), os = require('os');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const REPO = path.join(__dirname, '..');
const FN = 'https://yvllstktmjoedfsgojgs.supabase.co/functions/v1';
const KEY = 'sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB';   // the public key app.js ships with
const ONLY = process.env.ONLY || '';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(p, { method = 'GET', token, body } = {}) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${FN}${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, data: d };
}

// app.js as the server has it right now
const SRC = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8');
let appJs = SRC;
const V = (n) => `v2026.12.01-${n}`;
const put = (n, extra = '') => { appJs = SRC.replace(/const APP_VERSION = '[^']*'/, `const APP_VERSION = '${V(n)}'`) + extra; };
let hits = { head: 0, range: 0, full: 0 };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  let body;
  if (name === 'app.js') body = Buffer.from(appJs);
  else { const f = path.join(REPO, name); if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } body = fs.readFileSync(f); }
  const etag = '"' + crypto.createHash('md5').update(body).digest('hex').slice(0, 16) + '"';
  const ext = path.extname(name);
  const type = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json' }[ext] || 'application/octet-stream';
  const head = { 'Content-Type': type, 'Cache-Control': 'max-age=600', ETag: etag, 'Accept-Ranges': 'bytes' };
  if (req.method === 'HEAD') { if (name === 'app.js') hits.head++; res.writeHead(200, { ...head, 'Content-Length': body.length }); return res.end(); }
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (m) {
    const a = +m[1], b = Math.min(m[2] ? +m[2] : body.length - 1, body.length - 1);
    if (name === 'app.js') hits.range++;
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${body.length}`, 'Content-Length': b - a + 1 }); return res.end(body.subarray(a, b + 1));
  }
  if (name === 'app.js') hits.full++;
  res.writeHead(200, { ...head, 'Content-Length': body.length }); res.end(body);
});

function engines() {
  const list = [['Chrome', () => chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })]];
  const dir = path.join(os.homedir(), 'Library/Caches/ms-playwright'), wk = fs.existsSync(dir) && fs.readdirSync(dir).find((d) => d.startsWith('webkit-'));
  if (wk) list.push(['WebKit', () => webkit.launch({ executablePath: path.join(dir, wk, 'pw_run.sh') })]);
  return list;
}
const seedData = {
  mode: 'reward', rewardTarget: 100, punishThreshold: -80, history: [], archive: [], letters: [], photos: [],
  entries: { '2026-12': [{ id: 'e1', catId: '', catName: '测试', icon: '🧪', pts: 37, desc: 'test', charId: 'char1', month: '2026-12', date: '2026-12-01' }] },
  goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '呆呆', petSpecies: 'dog', petExp: 0, petBase: 0, petEquipped: '',
  wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24',
  categories: [], rewards: [], punishments: [], decorOwned: [], gameSaves: {},
};
async function newPage(browser, { flags = true, demo = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore', deviceScaleFactor: 2 });
  await ctx.route(/open-meteo/, (r) => r.abort());
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(([d, flags, demo]) => {
    if (flags) { localStorage.setItem('upd_on', '1'); localStorage.setItem('upd_every', '2500'); }
    if (demo && !sessionStorage.getItem('seeded')) { localStorage.setItem('love_score_data', JSON.stringify(d)); sessionStorage.setItem('seeded', '1'); }
  }, [seedData, flags, demo]);
  return { ctx, p, errs };
}
const ready = (p) => p.waitForFunction(() => typeof App !== 'undefined' && App._updTest && document.getElementById('app-version-tag')?.textContent, null, { timeout: 30000 });
const verTag = (p) => p.evaluate(() => document.getElementById('app-version-tag').textContent);
const shown = (p) => p.evaluate(() => ({
  start: !!document.getElementById('start-page') && getComputedStyle(document.getElementById('start-page')).display !== 'none',
  login: !document.getElementById('setup-overlay')?.classList.contains('hidden'),
  tab: document.documentElement.dataset.tab || 'home', url: location.search, upd: App._updTest(),
  toast: (document.querySelector('.toast.show') || {}).textContent || '',
}));
// wait for the page to reload by itself into version n, up to ms
async function reloadsTo(p, n, ms) {
  const t0 = Date.now();
  try { await p.waitForFunction((v) => typeof App !== 'undefined' && App._updTest && (document.getElementById('app-version-tag')?.textContent || '').includes(v), V(n), { timeout: ms, polling: 250 }); }
  catch (e) { return null; }
  return Date.now() - t0;
}
const toastSoon = async (p) => { for (let i = 0; i < 16; i++) { const t = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' ')); if (/已更新到/.test(t)) return t.trim(); await sleep(250); } return ''; };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const URL0 = `http://localhost:${server.address().port}/index.html`;
  let couple = null;
  if (ONLY !== 'demo') {
    const s = Date.now(), u1 = `t${s}_up1`, u2 = `t${s}_up2`;
    const r1 = await call('/auth-register', { method: 'POST', body: { username: u1, password: 'Pass123!', charId: 'char1' } });
    const r2 = await call('/auth-register', { method: 'POST', body: { username: u2, password: 'Pass123!', charId: 'char2', pairCode: r1.data.pairCode } });
    await call('/config', { method: 'PUT', token: r1.data.accessToken, body: { charName1: 'A1', charName2: 'B2', mode: 'reward', rewardTarget: 500 } });
    couple = { u1 };
    ok(r1.data.matchId && r1.data.matchId === r2.data.matchId, `throwaway couple ${u1} / ${u2}`);
  }
  for (const [name, launch] of engines()) {
    console.log(`\n${name}`);
    const browser = await launch();
    if (ONLY !== 'live') {
      console.log('  — demo, on 一起');
      put(900);
      const { ctx, p, errs } = await newPage(browser);
      await p.goto(URL0); await ready(p);
      await p.evaluate(() => document.getElementById('start-page')?.remove());
      await p.evaluate(() => App.demoMode()); await sleep(600);
      await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); App.nav('together'); }); await sleep(300);
      const s0 = await shown(p);
      ok(s0.upd.on && s0.upd.loaded && s0.tab === 'together', `the updater is on and knows which app.js it runs (${JSON.stringify(s0.upd)})`);

      hits = { head: 0, range: 0, full: 0 };
      await p.evaluate(() => App._updCheck()); await sleep(300);
      ok(!(await p.evaluate(() => App._updTest().newer)) && hits.head === 1 && hits.range === 0, `nothing new: one HEAD and nothing more (${JSON.stringify(hits)})`);
      put(900, '\n// re-saved, same version\n'); hits = { head: 0, range: 0, full: 0 };
      await p.evaluate(() => App._updCheck()); await sleep(300);
      await p.evaluate(() => App._updCheck()); await sleep(300);
      ok(!(await p.evaluate(() => App._updTest().newer)) && hits.range === 1 && hits.full === 0, `the same version saved again: its first 8 KB read once, no reload (${JSON.stringify(hits)})`);
      put(899); await p.evaluate(() => App._updCheck()); await sleep(400);
      ok(!(await p.evaluate(() => App._updTest().newer)) && (await verTag(p)).includes('v-900'), 'an older version on the server never pulls the phone back');

      // a game open: it waits
      await p.evaluate(() => App.openGames()); await sleep(500);
      put(902);
      await p.evaluate(() => App._updCheck()); await sleep(3000);
      const w = await p.evaluate(() => App._updTest());
      ok(w.newer === V(902) && w.busy === 'open' && (await verTag(p)).includes('v-900'), `with 小游戏 open it waits (${JSON.stringify({ newer: w.newer, busy: w.busy })})`);
      // …and says so, over the game (reported 2026-12-01: a phone left in 我们的家 sat on the old version with nothing to say why)
      const note = await p.evaluate(() => { const t = document.querySelector('.toast'); if (!t) return null; const r = t.getBoundingClientRect(), c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: t.textContent, seen: getComputedStyle(t).visibility !== 'hidden' && r.width > 0 && r.right <= innerWidth && r.left >= 0, taps: getComputedStyle(t).pointerEvents }; });
      ok(note && /有新版本 v-902 · 退出这里就会自己更新/.test(note.text) && note.seen && note.taps === 'none', `…and says so over the game, on the screen, taking no taps (「${note && note.text}」)`);
      await sleep(10500);   // the next wait: said once, not every 10 s
      ok(!(await p.evaluate(() => !!document.querySelector('.toast') && /有新版本/.test(document.querySelector('.toast').textContent))), 'said once, not again every 10 s while it waits');
      await p.evaluate(() => App.closeGames());
      const t1 = await reloadsTo(p, 902, 16000);
      ok(t1 !== null, `…and once it is closed the app reloads by itself (${t1} ms)`);
      const s1 = await shown(p);
      ok(!s1.start && !s1.login && s1.tab === 'together' && /[?&]u=/.test(s1.url), `back on 一起, no start page, no sign-in (${JSON.stringify({ start: s1.start, login: s1.login, tab: s1.tab, url: s1.url })})`);
      const toast = await toastSoon(p);
      ok(/已更新到 v-902/.test(toast), `and it says so: 「${toast}」`);
      ok(await p.evaluate(() => App._scoreTest().c1 === 37), 'the couple\'s points are all there');

      // the 10-minute check (2.5 s here), left alone
      put(903);
      const t2 = await reloadsTo(p, 903, 15000);
      ok(t2 !== null, `left alone, the periodic check finds the next version and reloads (${t2} ms)`);
      // a text box in use, and a tap a moment ago: it waits
      await p.evaluate(() => { const i = document.createElement('input'); i.id = 'upd-probe'; document.getElementById('app').appendChild(i); i.focus(); });
      ok((await p.evaluate(() => App._updTest().busy)) === 'typing', 'typing: it waits');
      await p.evaluate(() => document.getElementById('upd-probe').remove());
      await p.mouse.click(195, 300); await sleep(100);
      ok((await p.evaluate(() => App._updTest().busy)) === 'using', 'a tap a moment ago: it waits (15 s)');

      // hidden, then looked at again
      await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      put(904); hits = { head: 0, range: 0, full: 0 };
      await sleep(3500);
      ok(hits.head === 0 && (await verTag(p)).includes('v-903'), `in the background it asks nothing (${JSON.stringify(hits)})`);
      await p.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
      const t3 = await reloadsTo(p, 904, 8000);
      ok(t3 !== null && t3 < 4000, `coming back to the app: reloaded at once, before anything is touched (${t3} ms)`);
      const s3 = await shown(p);
      ok(!s3.start && !s3.login && s3.tab === 'together', 'again straight back in');
      ok(!errs.length, 'no page errors ' + errs.join(' | '));
      await ctx.close();

      // a fresh open is the usual start page; another site has it off
      const f = await newPage(browser);
      await f.p.goto(URL0); await ready(f.p); await sleep(400);
      const sf = await shown(f.p);
      ok(sf.start, 'a fresh open still shows the start page');
      await f.ctx.close();
      const o = await newPage(browser, { flags: false });
      await o.p.goto(URL0); await ready(o.p);
      ok(!(await o.p.evaluate(() => App._updTest().on)), 'off anywhere but the live site unless asked (the local suites edit app.js under open pages)');
      await o.ctx.close();
    }
    if (couple) {
      console.log('  — signed in, live backend, on 积分');
      put(910);
      const { ctx, p, errs } = await newPage(browser, { demo: false });
      await p.goto(URL0); await ready(p);
      await p.evaluate(() => { document.getElementById('start-page')?.remove(); document.getElementById('setup-overlay')?.classList.remove('hidden'); });
      await p.fill('#sn-username', couple.u1); await p.fill('#sn-password', 'Pass123!');
      await p.click('#sn-connect-btn');
      await p.waitForFunction(() => document.getElementById('setup-overlay')?.classList.contains('hidden'), null, { timeout: 45000 });
      await sleep(2500);
      await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); App.nav('points'); }); await sleep(400);
      // what a person would see while it comes back: never the start page, never the sign-in
      put(911);
      await p.evaluate(() => App._updCheck());
      const seen = [];
      const t0 = Date.now();
      while (Date.now() - t0 < 24000) {   // the sign-in tap was ~3 s ago and a tap holds the reload 15 s (busy), so 15 s was a coin toss
        const s = await p.evaluate(() => {
          const sp = document.getElementById('start-page');
          return { v: (document.getElementById('app-version-tag')?.textContent || ''), sp: !!sp && getComputedStyle(sp).display !== 'none', login: !document.getElementById('setup-overlay')?.classList.contains('hidden') };
        }).catch(() => null);
        if (s) seen.push(s);
        if (s && s.v.includes('v-911') && await p.evaluate(() => typeof App !== 'undefined' && App._scoreTest && App._updTest && !document.documentElement.classList.contains('upd-back')).catch(() => false)) break;
        await sleep(100);
      }
      const after = seen.filter((s) => s.v.includes('v-911') || !s.v);
      ok(seen.some((s) => s.v.includes('v-911')), `signed in: the new version arrives by itself (${Date.now() - t0} ms)`);
      ok(after.length && after.every((s) => !s.sp && !s.login), `never the start page or the sign-in on the way back (${after.length} looks)`);
      await sleep(1500);
      const s4 = await shown(p);
      ok(!s4.start && !s4.login && s4.tab === 'points', `back on 积分, signed in (${JSON.stringify({ tab: s4.tab })})`);
      ok(await p.evaluate(() => /A1/.test(document.body.textContent)), 'the couple is there, loaded from the server');
      const toast = await toastSoon(p);
      ok(/已更新到 v-911/.test(toast), `「${toast}」`);
      ok(!errs.length, 'no page errors ' + errs.join(' | '));
      await ctx.close();
    }
    await browser.close();
  }
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
