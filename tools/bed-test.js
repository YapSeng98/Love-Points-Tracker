// 我们的家 · T1 the bed (2026-12-06): lying down, the duvet, lights out at night, 呆呆 off to its own 宠物屋 to sleep, asleep after you leave,
// 盖被子 / 晚安吻 / 一起睡 for a sleeping partner, the note they find, waking up in bed. Demo data, a fixed clock.
// Serve the repo on :8765 first (or APP_URL=…).  node tools/bed-test.js   (ONLY=bed,night,pethome,away,wake,note,tuck,rules,fit,light)
const path = require('path');
const { chromium } = require(process.env.PW || path.join(process.env.HOME, '.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core'));
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const on = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const T = (ok, name, extra = '') => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || !extra ? '' : '  — ' + extra)); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const own = (ids) => ids.map((id, n) => ({ id: 'h' + n, itemId: id, owner: 'char1', itemName: id, itemIcon: '', ptsSpent: 0 }));
const NOW = Date.parse('2026-12-06T22:10:00+08:00');
function seed(lv, home) {
  return {
    mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries: {}, history: [], archive: [], letters: [], photos: [],
    goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '呆呆', petSpecies: 'dog', petExp: 3200, petBase: 0, petEquipped: '',
    wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24',
    categories: [], rewards: [], punishments: [], decorOwned: own(lv === 3 ? ['hm_lv2', 'hm_lv3'] : ['hm_lv2']),
    gameSaves: home ? { home: { data: home, rev: 1 } } : {},
  };
}
const blankHome = (o = {}) => ({ v: 1, pots: [], picked: 0, album: {}, log: [], pos: {}, deco: {}, ...o });

async function house(browser, { lv = 2, when = NOW, w = 1280, h = 800, home = null, reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.clock.install({ time: new Date(when) });
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.addInitScript(([d]) => { if (sessionStorage.getItem('seeded')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d));
    localStorage.setItem('hm_hinted', '1'); localStorage.setItem('hm_welcomed', '1'); sessionStorage.setItem('seeded', '1'); }, [seed(lv, home)]);
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove());
  await p.evaluate(() => App.demoMode()); await sleep(450);
  await p.evaluate(() => { document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); });
  await p.evaluate(() => App.openHome());
  await p.waitForFunction(() => !!(window.HomeGame && HomeGame.test.state()), null, { timeout: 15000 });
  await sleep(1400);
  const H = (fn, ...a) => p.evaluate(([f, a]) => (0, eval)(f)(HomeGame.test, ...a), [fn.toString(), a]);
  return { p, ctx, errs, H };
}
const bedSeats = (H) => H(t => t.seatsNow().map((s, i) => ({ ...s, i })).filter(s => s.bed != null));
// the screen point of a scene point
const scr = (H, x, y) => H((t, x, y) => { const s = t.state(), r = document.querySelector('.hm-actors').getBoundingClientRect(); return { x: r.x + x / 100 * s.W, y: r.y + y / 100 * s.H }; }, x, y);

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });

  if (on('bed')) {
    console.log('lying down');
    const { p, ctx, errs, H } = await house(browser);
    const bs = await bedSeats(H);
    T(bs.length === 2 && bs[0].i + 1 === bs[1].i && bs[0].x < bs[1].x, 'the bed has two spots, side by side, after the sofa\'s', JSON.stringify(bs));
    await H((t, x) => t.teleport(x, 0), bs[0].x - 9); await sleep(250);
    T((await H(t => t.bed().label)).includes('睡觉'), 'beside it at night the button says 😴 睡觉', await H(t => t.bed().label));
    // a real tap on the bed's left pillow
    const bed = (await H(t => t.bed().beds))[0];
    const pt = await scr(H, bs[0].x, bed.y - 5);
    await p.mouse.click(pt.x, pt.y); await sleep(3200);
    const st = await H(t => t.bed());
    T(st.me.sit === bs[0].i && st.duvets === 1, 'a tap on the bed: you walk there and lie down, under the duvet', JSON.stringify(st));
    T(await p.evaluate(() => document.querySelector('.hm-ch.hm-me').classList.contains('hm-sleep')), 'eyes closed');
    T(st.label.includes('起床'), 'the button says ☀️ 起床', st.label);
    // the head is on the pillow: eyes at the pillow's middle (44% down the bed drawing), within the pillow's half
    const g = await p.evaluate(() => {
      const bedEl = [...document.querySelectorAll('.hm-thing')].find(e => e.querySelector('svg') && e.dataset.dz && e.dataset.dz.includes('bed'));
      const b = bedEl.getBoundingClientRect(), e = document.querySelector('.hm-ch.hm-me .hm-zeyes').getBoundingClientRect();
      return { by: b.y, bh: b.height, bx: b.x, bw: b.width, ey: e.y + e.height / 2, ex: e.x + e.width / 2 };
    });
    T(Math.abs(g.ey - (g.by + .44 * g.bh)) < .07 * g.bh && g.ex > g.bx + .12 * g.bw && g.ex < g.bx + .5 * g.bw, 'the head is on the left pillow', JSON.stringify(g));
    // (the duvet takes no taps, so this is geometry: its top edge under the chin, and drawn in front of you)
    const cover = await p.evaluate(() => { const de = document.querySelector('.hm-duvet'), d = de.getBoundingClientRect(), me = document.querySelector('.hm-ch.hm-me'), b = me.querySelector('svg').getBoundingClientRect();
      return { top: d.y + .512 * d.height, chin: b.y + b.height * .62, eyes: b.y + b.height * .45, dz: +de.style.zIndex, mz: +me.style.zIndex, l: d.x, r: d.right, cx: b.x + b.width / 2 }; });
    T(cover.top < cover.chin && cover.top > cover.eyes && cover.dz > cover.mz && cover.cx > cover.l && cover.cx < cover.r, 'the duvet is over the body, the face above it', JSON.stringify(cover));
    await p.click('[data-a="sit"]'); await sleep(900);
    const up = await H(t => ({ b: t.bed(), me: t.state().cs }));
    T(up.b.me.sit === -1 && up.b.duvets === 0 && !(await H((t, x, y) => t.blocked ? t.blocked(x, y, 0) : false, up.me.x, up.me.y)), '☀️ 起床: up, out beside the bed, the duvet gone', JSON.stringify(up));
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
  }

  if (on('night')) {
    console.log('lights out');
    const { p, ctx, errs, H } = await house(browser);
    const bs = await bedSeats(H);
    await H((t, i) => t.sitAt(i), bs[0].i); await sleep(3200);
    await sleep(1200); await H(t => t.bedSince(8100)); await sleep(300);
    T((await H(t => t.bed())).dim === 1, 'alone in bed at night: the room dims after 8 s');
    await H(t => t.fakePeer(100, 88)); await H((t, i) => t.peerSeat(i, 0), bs[1].i);
    await sleep(1200); await H(t => t.bedSince(6100)); await sleep(400);
    const st = await H(t => t.bed());
    T(st.dim === 2 && !!st.petBed && st.petBed.home === 1 && st.petBed.fi === 0, 'both of you: the light goes out after 6 s, and 呆呆 sets off for its own 宠物屋', JSON.stringify(st));
    const mask = await p.evaluate(() => getComputedStyle(document.querySelector('.hm-bdim')).maskImage || getComputedStyle(document.querySelector('.hm-bdim')).webkitMaskImage);
    T(/radial-gradient/.test(mask), 'the moon still comes in at the window', mask);
    // asked 2026-12-06: 「if we both sleep then we pet or baby should go back and sleep」
    const gone = await p.waitForFunction(() => HomeGame.test.bed().petHome, null, { timeout: 40000, polling: 250 }).then(() => true, () => false);
    await sleep(1200);
    const home = await p.evaluate(() => { const pe = document.querySelector('.hm-pet'), d = document.querySelector('.hm-door'), z = d && d.querySelector('.hm-door-zz'), b = HomeGame.test.bed(), r = d.getBoundingClientRect(), q = pe.getBoundingClientRect();
      return { op: +getComputedStyle(pe).opacity, zz: !!(z && getComputedStyle(z).display !== 'none'), label: d.getAttribute('aria-label'), curl: pe.classList.contains('hm-pcurl'),
        tag: d.querySelector('.hm-door-tn').textContent, toast: (document.querySelector('.hm-toast:not([hidden])') || {}).textContent || '',
        atDoor: Math.abs((q.x + q.width / 2) - (r.x + r.width / 2)) < r.width, pet: b.pet }; });
    T(gone && home.atDoor && home.pet.fi === 0, '呆呆 walks out to the garden, to its 宠物屋\'s door', JSON.stringify(home));
    T(home.op < .05 && home.zz && !home.curl, 'and goes in to sleep: gone inside, z z z over the roof', JSON.stringify(home));
    T(home.tag === '💤 呆呆睡着了' && /（在睡觉）$/.test(home.label), `its door says so: 「${home.tag}」 (and 「${home.label}」 to a screen reader)`);
    T(/呆呆回自己的小窝睡觉了/.test(home.toast), `the view stays on you in bed, so the house says where it went: 「${home.toast}」`);
    await H(t => t.redraw()); await sleep(400);
    T(await p.evaluate(() => !!document.querySelector('.hm-door.hm-dsleep')), 'still asleep after the house is drawn again');
    // 2026-12-24: the house drawn again (a new day at midnight) replaced the lights-out with nothing, and bedTick saw no change
    const dimNow = () => p.evaluate(() => { const e = document.querySelector('.hm-bdim:not(.hm-rdark)'); if (!e) return { el: false };
      const r = e.getBoundingClientRect(); return { el: true, on2: e.classList.contains('hm-on2'), op: +getComputedStyle(e).opacity, w: Math.round(r.width), h: Math.round(r.height) }; });
    const dr = await dimNow();
    T(dr.el && dr.on2 && dr.op > .95 && dr.w > 40 && dr.h > 40 && (await H(t => t.bed())).dim === 2, 'the light stays out after the house is drawn again (at once, no fade)', JSON.stringify(dr));
    await p.clock.setSystemTime(new Date(Date.parse('2026-12-07T00:00:30+08:00'))); await H(t => t.tick());
    const mid = await dimNow(), day = await H(t => t.state().today || '');
    T(mid.el && mid.on2 && mid.op > .95 && (await H(t => t.bed())).dim === 2, 'midnight: a new day, and the light is still out', JSON.stringify({ mid, day }));
    await H((t) => t.peerSeat(-1, 0));
    await p.waitForFunction(() => +getComputedStyle(document.querySelector('.hm-pet')).opacity > .9, null, { timeout: 3000, polling: 100 }).catch(() => {});   // out of its house: wait for it, not a fixed time
    const up = await H(t => t.bed());
    T(up.dim !== 2 && !up.petBed, 'one gets up: the light comes back on', JSON.stringify(up));
    const out = await p.evaluate(() => ({ op: +getComputedStyle(document.querySelector('.hm-pet')).opacity, zz: !!document.querySelector('.hm-door.hm-dsleep'), tag: document.querySelector('.hm-door-tn').textContent }));
    T(!up.petHome && out.op > .9 && !out.zz && out.tag === '🐾 呆呆的小窝', '…and 呆呆 comes back out of its house', JSON.stringify(out));
    await sleep(2500);
    const back = await H(t => t.bed());
    T(back.pet && (back.pet.fi !== 0 || Math.abs(back.pet.x - home.pet.x) > 3), '…and comes back to you', JSON.stringify([home.pet, back.pet]));
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
    // by day, no darkness
    const d = await house(browser, { when: Date.parse('2026-12-06T10:30:00+08:00') });
    const b2 = await bedSeats(d.H);
    await d.H((t, x) => t.teleport(x, 0), b2[0].x - 9); await sleep(250);
    T((await d.H(t => t.bed().label)).includes('躺会儿'), 'by day the button says 🛌 躺会儿');
    await d.H((t, i) => t.sitAt(i), b2[0].i); await sleep(3200); await sleep(1200); await d.H(t => t.bedSince(9000));
    T((await d.H(t => t.bed())).dim === 0, 'by day the room never dims');
    await d.ctx.close();
  }

  if (on('pethome')) {
    console.log('呆呆 goes home to sleep: upstairs, reduced motion, a phone');
    // both of you in the bed: you walk there and lie down (waited for, not a fixed time), YY is already in it, and the light goes out
    const bothAsleep = async ({ p, H }) => {
      await p.waitForFunction(() => HomeGame.test.seatsNow().filter(s => s.bed != null).length === 2, null, { timeout: 8000, polling: 200 }).catch(() => {});   // the house is built
      const bs = await bedSeats(H);
      if (bs.length < 2) return bs;
      await H((t, i) => t.sitAt(i), bs[0].i);
      await p.waitForFunction((i) => HomeGame.test.bed().me.sit === i, bs[0].i, { timeout: 12000, polling: 200 }).catch(() => {});
      await H(t => t.fakePeer(100, 88)); await H((t, i) => t.peerSeat(i, 0), bs[1].i);
      await p.waitForFunction(() => HomeGame.test.bed().want === 2, null, { timeout: 3000, polling: 100 }).catch(() => {});   // the house has seen you both lie down
      return bs;
    };
    const homeNow = (p) => p.evaluate(() => { const pe = document.querySelector('.hm-pet'), d = document.querySelector('.hm-door'), z = d && d.querySelector('.hm-door-zz'), r = d.getBoundingClientRect(), q = pe.getBoundingClientRect();
      return { op: +getComputedStyle(pe).opacity, zz: !!(z && getComputedStyle(z).display !== 'none'), anim: z ? getComputedStyle(z.querySelector('i')).animationName : '', sleep: d.classList.contains('hm-dsleep'),
        atDoor: Math.abs((q.x + q.width / 2) - (r.x + r.width / 2)) < r.width, pet: HomeGame.test.bed().pet }; });

    // 两层小楼: the bed is upstairs, the 宠物屋 is in the garden: 呆呆 comes down the stairs and out
    const u = await house(browser, { lv: 3 });
    const ub = await bothAsleep(u);
    T(ub.length === 2 && ub[0].fi === 1 && (await u.H(t => t.bed())).me.sit === ub[0].i, 'upstairs: the two of you in the bed on the first floor', JSON.stringify(ub));
    const upstairs = await u.p.waitForFunction(() => HomeGame.test.bed().pet.fi === 1, null, { timeout: 15000, polling: 200 }).then(() => true, () => false);
    T(upstairs, '呆呆 has followed you up the stairs', JSON.stringify((await u.H(t => t.bed())).pet));
    await u.H(t => t.bedSince(6100));
    T((await u.H(t => t.bed())).petBed?.fi === 0, 'lights out: it sets off for the 宠物屋 on the ground floor', JSON.stringify((await u.H(t => t.bed())).petBed));
    const uGone = await u.p.waitForFunction(() => HomeGame.test.bed().petHome, null, { timeout: 40000, polling: 250 }).then(() => true, () => false);
    const uh = await homeNow(u.p);
    T(uGone && uh.pet.fi === 0 && uh.atDoor && uh.sleep, '…walks down the stairs and out to its door, and goes in to sleep', JSON.stringify(uh));
    T(!u.errs.length, 'upstairs: no page errors', u.errs.join(' | '));
    await u.ctx.close();

    // reduced motion: no walk to watch, no fade: it is gone inside at once, and the z z z over the roof hold still
    const r = await house(browser, { reduce: true });
    await bothAsleep(r); await r.H(t => t.bedSince(6100));
    const rGone = await r.p.waitForFunction(() => HomeGame.test.bed().petHome, null, { timeout: 8000, polling: 'raf' }).then(() => true, () => false);
    const rh = await homeNow(r.p);
    T(rGone && rh.op < .05, 'reduced motion: 呆呆 is gone inside at once (no fade)', JSON.stringify(rh));
    T(rh.zz && rh.anim === 'none', 'reduced motion: the z z z over its roof hold still', JSON.stringify(rh));
    T(!r.errs.length, 'reduced motion: no page errors', r.errs.join(' | '));
    await r.ctx.close();

    // a phone: the view stays on you in bed, and the line that says where 呆呆 went fits on the screen
    const [w, h] = [390, 844];
    const ph = await house(browser, { w, h });
    await bothAsleep(ph); await ph.H(t => t.bedSince(6100));
    const said = await ph.p.waitForFunction(() => { const e = document.querySelector('.hm-toast:not([hidden])'); return !!e && /回自己的小窝睡觉了/.test(e.textContent); }, null, { timeout: 40000, polling: 100 }).then(() => true, () => false);
    const tm = await ph.p.evaluate(() => { const e = document.querySelector('.hm-toast:not([hidden])'); if (!e) return null; const b = e.getBoundingClientRect();
      return { text: e.textContent, l: b.left, r: b.right, t: b.top, b: b.bottom, sw: e.scrollWidth, cw: e.clientWidth }; });
    T(said && !!tm && tm.l >= 0 && tm.r <= w && tm.t >= 0 && tm.b <= h && tm.sw <= tm.cw + 1, `${w}×${h}: 「${tm ? tm.text : ''}」 fits on the screen`, JSON.stringify(tm));
    T(!ph.errs.length, `${w}×${h}: no page errors`, ph.errs.join(' | '));
    await ph.ctx.close();
  }

  if (on('away')) {
    console.log('asleep after leaving');
    const spot = { x: 116.6, y: 81.9, f: 0 };
    const fresh = blankHome({ pos: { char2: { ...spot, at: NOW - 3600e3, z: 1, zt: NOW - 5400e3 } } });
    const { p, ctx, errs, H } = await house(browser, { home: fresh });
    const st = await H(t => t.bed());
    T(st.peer.away && st.peer.sit >= 0 && st.duvets === 1, 'YY left from bed an hour ago: she is asleep there', JSON.stringify(st));
    T(await p.evaluate(() => getComputedStyle(document.querySelector('.hm-ch[data-k="yy"]')).opacity) === '1', 'drawn at full strength, not faded');
    // tap her: what to do for her
    const pt = await scr(H, spot.x, spot.y - 6);
    await p.mouse.click(pt.x, pt.y); await sleep(300);
    T(await p.evaluate(() => [...document.querySelectorAll('.hm-zmenu [data-z]')].map(b => b.dataset.z).join()) === 'tuck,kiss,lie,x', 'a tap on her: 盖被子 / 晚安吻 / 一起睡');
    T(await p.evaluate(() => /YY 在睡觉 · 20:40 睡下的/.test(document.querySelector('.hm-zmenu').textContent)), 'it says when she went to sleep (20:40)');
    await p.keyboard.press('Escape');
    T(await p.evaluate(() => !document.querySelector('.hm-zmenu')), 'Esc closes it');
    await ctx.close();
    const old = await house(browser, { home: blankHome({ pos: { char2: { ...spot, at: NOW - 13 * 3600e3, z: 1, zt: NOW - 14 * 3600e3 } } }) });
    T((await old.H(t => t.bed())).peer.sit === -1, 'left from bed 13 h ago: not asleep there any more');
    T(!errs.length && !old.errs.length, 'no page errors', errs.concat(old.errs).join(' | '));
    await old.ctx.close();
  }

  if (on('tuck')) {
    console.log('盖被子 · 晚安吻 · 一起睡');
    const spot = { x: 116.6, y: 81.9, f: 0 };
    const { p, ctx, errs, H } = await house(browser, { home: blankHome({ pos: { char2: { ...spot, at: NOW - 600e3, z: 1, zt: NOW - 900e3 } } }) });
    const peer = (await H(t => t.bed())).peer.sit;
    await H((t, i) => t.zMenu(i), peer); await sleep(200);
    await p.click('.hm-zmenu [data-z="tuck"]'); await sleep(3400);
    const st = await H(t => t.bed());
    T(st.notes.length === 1 && st.notes[0].to === 'char2' && st.notes[0].by === 'char1' && st.notes[0].k === 'tuck', '盖被子: you walk over, and a note for her is in the save', JSON.stringify(st.notes));
    T(await p.evaluate(() => document.querySelector('.hm-duvet')?.classList.contains('hm-tuck')), 'the duvet settles');
    T(st.me.sit === -1, 'you stay standing beside the bed');
    await H((t, i) => t.zMenu(i), peer); await p.click('.hm-zmenu [data-z="lie"]'); await sleep(3400);
    const s2 = await H(t => t.bed());
    T(s2.me.sit === (peer ^ 1) && s2.duvets === 1, '一起睡: you lie down on the other pillow', JSON.stringify(s2));
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
  }

  if (on('note')) {
    console.log('the note she finds');
    const { p, ctx, errs, H } = await house(browser, { home: blankHome({ notes: [{ id: 'nabc123', by: 'char2', to: 'char1', k: 'tuck', at: NOW - 3600e3 }] }) });
    const said = await p.evaluate(() => document.querySelector('.hm-root')?.innerText || '');
    T(/YY .*21:10 来看过你，给你盖了被子/.test(said), 'opening the house: 「YY 21:10 来看过你，给你盖了被子」', said.slice(0, 120));
    await sleep(2800);
    T((await H(t => t.bed())).notes.length === 0, '…then it is gone from the save');
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
  }

  if (on('wake')) {
    console.log('waking up');
    const spot = { x: 110.6, y: 81.9, f: 0 };
    const morning = Date.parse('2026-12-07T07:40:00+08:00');
    const { p, ctx, errs, H } = await house(browser, { when: morning, home: blankHome({ pos: { char1: { ...spot, at: morning - 8 * 3600e3, z: 1, zt: morning - 9 * 3600e3 } } }) });
    await sleep(600);
    const st = await H(t => t.bed());
    T(st.me.sit >= 0 && st.me.awake, 'opened 8 h after leaving from bed: you wake up in it', JSON.stringify(st));
    T(await p.evaluate(() => !document.querySelector('.hm-ch.hm-me').classList.contains('hm-sleep') && /早安/.test(document.querySelector('.hm-root').innerText)), 'eyes open, 「早安」');
    T(st.label.includes('起床'), 'the button says ☀️ 起床');
    // leaving from bed asleep writes it down; awake, it doesn't
    await p.evaluate(() => HomeGame.close()); await sleep(300);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).gameSaves.home.data.pos.char1);
    T(saved && !saved.z, 'leaving awake (just woken up): not asleep there', JSON.stringify(saved));
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
    const n = await house(browser);
    const bs = await bedSeats(n.H);
    await n.H((t, i) => t.sitAt(i), bs[1].i); await sleep(3300);
    await n.p.evaluate(() => HomeGame.close()); await sleep(300);
    const s2 = await n.p.evaluate(() => JSON.parse(localStorage.getItem('love_score_data')).gameSaves.home.data.pos.char1);
    T(s2 && s2.z === 1 && s2.zt <= s2.at, 'leaving asleep: the save says so, and when you went to sleep', JSON.stringify(s2));
    await n.ctx.close();
  }

  if (on('rules')) {
    console.log('the save\'s rules');
    const { ctx, H } = await house(browser);
    const r = await H(t => {
      const d = t.blank(), ok = (op, data = d) => !!t.apply(data, op);
      const n = { t: 'note', who: 'char1', to: 'char2', k: 'tuck', at: 5, id: 'nabcdef' };
      const d1 = t.apply(d, n);
      return {
        good: ok(n), self: ok({ ...n, to: 'char1' }), kind: ok({ ...n, k: 'x' }), id: ok({ ...n, id: 'bad id' }), twice: ok(n, d1),
        seenByOther: ok({ t: 'noteseen', who: 'char1', id: 'nabcdef' }, d1), seen: ok({ t: 'noteseen', who: 'char2', id: 'nabcdef' }, d1),
        four: (() => { let x = d; for (let i = 0; i < 6; i++) x = t.apply(x, { ...n, id: 'nabcde' + i }); return x.notes.length; })(),
        pos: t.apply(d, { t: 'pos', who: 'char1', x: 10, y: 80, f: 0, at: 100, z: 1, zt: 50 }).pos.char1,
        posLater: t.apply(d, { t: 'pos', who: 'char1', x: 10, y: 80, f: 0, at: 100, z: 1, zt: 500 }).pos.char1.zt,
        junk: t.norm({ notes: [{ id: 'x' }, null, { id: 'nq1234', by: 'char1', to: 'char2' }] }).notes.length,
      };
    });
    T(r.good && !r.self && !r.kind && !r.id && !r.twice, 'a note: to the other one, 盖被子 only, a proper id, once', JSON.stringify(r));
    T(!r.seenByOther && r.seen, 'only the one it is for can clear it');
    T(r.four === 4, 'four at most');
    T(r.pos.z === 1 && r.pos.zt === 50 && r.posLater === 100, 'pos keeps z and when you went to sleep (never after you left)');
    T(r.junk === 1, 'junk notes are dropped');
    await ctx.close();
  }

  if (on('light')) {
    console.log('the lamp is the room\'s switch at night; the bench upstairs');
    const { p, ctx, errs, H } = await house(browser);   // 两层小楼's ground floor at 22:10
    const lamp = await H(t => t.builtins().find(b => b.k === 'lamp'));
    const hit = await H((t, x, y) => t.lampAt(x, y - 3), lamp.x, lamp.y);
    T(!!hit && !!hit.room, 'at night a tap on the lamp means its room\'s light', JSON.stringify(hit));
    const bb = await (await p.$('[data-dz="hm_b_lamp"]')).boundingBox();
    await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height * .35); await sleep(4000);
    T(JSON.stringify(await H(t => t.lights())) === JSON.stringify([hit.room]), 'a real tap walks you over and the light goes out', JSON.stringify(await H(t => t.lights())));
    const dk = await p.evaluate(r => { const e = document.querySelector(`.hm-rdark[data-room="${r}"]`); if (!e) return null; const cs = getComputedStyle(e);
      return { on: e.classList.contains('hm-on2'), mask: cs.maskImage || cs.webkitMaskImage || '', taps: cs.pointerEvents }; }, hit.room);
    T(!!dk && dk.on && /radial-gradient/.test(dk.mask), 'the room goes dark, the moon still at its window', JSON.stringify(dk));
    T(!!dk && dk.taps === 'none', 'the dark takes no taps');
    await H(t => t.redraw());
    T(await p.evaluate(r => { const e = document.querySelector(`.hm-rdark[data-room="${r}"]`); return !!e && e.classList.contains('hm-on2'); }, hit.room), 'the house drawn again (a new day at midnight): the room is still dark');
    await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height * .35); await sleep(600);
    T((await H(t => t.lights())).length === 0 && !(await p.$('.hm-rdark')), 'tapped again (standing by it): the light comes back at once');
    await H((t, r) => t.hear({ t: 'lt', r, off: 1 }), hit.room); await sleep(200);
    T((await H(t => t.lights())).includes(hit.room), 'the partner switching it off reaches this phone');
    await H(t => t.hear({ t: 'lt', r: 'nowhere', off: 1 })); await H(t => t.hear({ t: 'lt', r: 5, off: 1 }));
    T((await H(t => t.lights())).length === 1, 'a room that is not there, or junk, is ignored');
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
    const d = await house(browser, { when: Date.parse('2026-12-06T13:00:00+08:00') });
    const db = await (await d.p.$('[data-dz="hm_b_lamp"]')).boundingBox();
    await d.p.mouse.click(db.x + db.width / 2, db.y + db.height * .35); await sleep(4000);
    T((await d.H(t => t.lights())).length === 0 && !(await d.p.$('.hm-rdark')), 'by day a tap on the lamp switches nothing');
    await d.ctx.close();
    const u = await house(browser, { lv: 3 });
    const bench = await u.H(t => t.builtins().find(b => b.k === 'bench'));
    const bseats = await u.H((t, y) => t.seatsNow().map((s, i) => ({ ...s, i })).filter(s => s.bed == null && Math.abs(s.y - .35 - y) < .05), bench.y);
    T(bseats.length === 2 && bseats.every(s => s.fi === 1) && bseats[0].x < bench.x && bseats[1].x > bench.x, 'the bench upstairs is two seats, one each side', JSON.stringify(bseats));
    const at = await u.H((t, x, y) => t.sofaSeatAt(x, y), bench.x + 1, bench.y - 1.5);
    T(at === bseats[1].i, 'a tap on the bench means the seat nearer the tap', String(at));
    await u.H((t, i) => t.sitAt(i), at); await sleep(7000);
    const me = await u.H(t => t.bed());
    T(me.me.sit === at && me.label.includes('站起来'), '…you walk up and sit on it; the button says 🧍 站起来', JSON.stringify(me.me) + ' ' + me.label);
    T(!u.errs.length, 'no page errors upstairs', u.errs.join(' | '));
    await u.ctx.close();
  }

  if (on('fit')) {
    console.log('phones, upstairs, reduced motion');
    for (const [w, h] of [[360, 740], [390, 844], [844, 390]]) {
      const spot = { x: 116.6, y: 81.9, f: 0 };
      const { p, ctx, errs, H } = await house(browser, { w, h, home: blankHome({ pos: { char2: { ...spot, at: NOW - 600e3, z: 1, zt: NOW - 900e3 } } }) });
      await H((t, i) => t.zMenu(i), (await H(t => t.bed())).peer.sit); await sleep(200);
      const m = await p.evaluate(() => { const r = document.querySelector('.hm-zmenu').getBoundingClientRect(); const bs = [...document.querySelectorAll('.hm-zm-b button')].map(b => b.getBoundingClientRect());
        return { l: r.left, r: r.right, t: r.top, b: r.bottom, minH: Math.min(...bs.map(b => b.height)), minW: Math.min(...bs.map(b => b.width)) }; });
      T(m.l >= 0 && m.r <= w && m.t >= 0 && m.b <= h && m.minH >= 44 && m.minW >= 44, `${w}×${h}: the menu fits, buttons big enough`, JSON.stringify(m));
      T(!errs.length, `${w}×${h}: no page errors`, errs.join(' | '));
      await ctx.close();
    }
    const u = await house(browser, { lv: 3 });
    const bs = await bedSeats(u.H);
    T(bs.length === 2 && bs[0].fi === 1, 'the two-storey house: the bed is upstairs');
    // a long walk (across the house and up the stairs): wait for it rather than a fixed time, which a busy machine outran
    await u.H((t, i) => t.sitAt(i), bs[0].i);
    await u.p.waitForFunction((i) => HomeGame.test.bed().me.sit === i, bs[0].i, { timeout: 12000, polling: 200 }).catch(() => {});
    T((await u.H(t => t.bed())).me.sit === bs[0].i, '…you walk up the stairs and lie down');
    await u.ctx.close();
    const r = await house(browser, { reduce: true });
    const rb = await bedSeats(r.H);
    await r.H((t, i) => t.sitAt(i), rb[0].i); await sleep(3200);
    T(await r.p.evaluate(() => getComputedStyle(document.querySelector('.hm-ch.hm-me .hm-zz i')).animationName) === 'none', 'reduced motion: the zzz hold still');
    await r.ctx.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
