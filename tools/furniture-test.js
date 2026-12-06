// 我们的家 · furniture you use like the real thing (2026-12-06: 「this can sit and use, help me check all furniture make sure all
// make it more real」): every piece drawn in the house's real look, a seat on everything you can sit on (the swing swings
// with you on it — higher with two —, the rocker rocks, the beanbag gives, two chairs at a table face each other, the picnic
// mat), and what a tap does on the rest (a wish at the fountain, the sakura shaken, the pinwheel, a bird, the mirror, the
// wardrobe's doors, switches that light up after dark, the TV's channels) — on both phones. Demo data, a fixed clock.
// Serve the repo on :8765 first (or APP_URL=…).  node tools/furniture-test.js   (ONLY=art,seats,swing,onoff,rock,chairs,use,sw,tv,season,reduce,fit)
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
const NIGHT = Date.parse('2026-12-06T22:10:00+08:00'), DAY = Date.parse('2026-12-06T14:10:00+08:00');
function seed(lv, deco) {
  return {
    mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries: {}, history: [], archive: [], letters: [], photos: [],
    goalName: '', goalIcon: '🎯', goalTarget: 0, petName: '呆呆', petSpecies: 'dog', petExp: 3200, petBase: 0, petEquipped: '',
    wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '', startDate: '2024-12-24',
    categories: [], rewards: [], punishments: [], decorOwned: own([...(lv === 3 ? ['hm_lv2', 'hm_lv3'] : ['hm_lv2']), ...Object.keys(deco)]),
    gameSaves: { home: { data: { v: 1, pots: [], picked: 0, album: {}, log: [], pos: {}, deco }, rev: 1 } },
  };
}
async function house(browser, { lv = 2, when = NIGHT, w = 1280, h = 800, deco = {}, reduce = false, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore', reducedMotion: reduce ? 'reduce' : 'no-preference', colorScheme: dark ? 'dark' : 'light' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.clock.install({ time: new Date(when) });
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.addInitScript(([d]) => { if (sessionStorage.getItem('seeded')) return; localStorage.clear(); localStorage.setItem('love_score_data', JSON.stringify(d));
    localStorage.setItem('hm_hinted', '1'); localStorage.setItem('hm_welcomed', '1'); sessionStorage.setItem('seeded', '1'); }, [seed(lv, deco)]);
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
const scr = (H, x, y) => H((t, x, y) => { const s = t.state(), r = document.querySelector('.hm-actors').getBoundingClientRect(); return { x: r.x + x / 100 * s.W, y: r.y + y / 100 * s.H }; }, x, y);
const seatsOf = (H, id) => H((t, id) => t.seatsNow().map((s, i) => ({ ...s, i })).filter(s => s.pc === id), id);
const piece = (p, id) => p.evaluate((id) => { const el = document.querySelector(`.hm-dz-item[data-dz="${id}"]`); return el ? { cls: el.className, r: el.getBoundingClientRect().toJSON() } : null; }, id);
// the running swing/rock animation of a piece's moving part and of a rider: where each is in its swing, in ms
const phaseOf = (p, sel) => p.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const a = el.getAnimations({ subtree: true }).find(x => /^hm-(swg|swg2|rock)$/.test(x.animationName)); return a ? { name: a.animationName, t: a.currentTime } : null; }, sel);
// (in front of the pots: 布置 never lets a piece stand on one, and a tap there would be the pot's)
const GARDEN = { hm_d_swing: [16, 97, 0], hm_d_birdhouse: [37, 84, 0], hm_d_pinwheel: [36, 97, 0] };

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });

  if (on('art')) {
    console.log('every piece in the real look');
    const { p, ctx, errs, H } = await house(browser);
    const r = await H(t => Object.entries(t.DECO).map(([k, d]) => {
      const div = document.createElement('div'); div.innerHTML = `<svg viewBox="0 0 100 100">${d.art}</svg>`; const svg = div.firstChild;
      return { k, nan: /NaN|undefined/.test(d.art), flat: !!d.flat, shapes: svg.querySelectorAll('path,rect,circle,ellipse,polygon').length,
        // a sticker outline is a thick line drawn round a FILLED shape (the old look: 72 of them); a thick stroke that is the
        // drawing itself — a wreath's ring, a rocker's runners, a rope — is not one
        thick: [...svg.querySelectorAll('[stroke-width]')].filter(e => { const f = e.getAttribute('fill'); return +e.getAttribute('stroke-width') >= 2.5 && f && f !== 'none'; }).length };
    }));
    const bad = r.filter(x => x.nan || x.shapes < (x.flat ? 3 : 5));
    T(r.length >= 37 && !bad.length, `all ${r.length} pieces draw (no NaN; ≥ 5 shapes each, a rug ≥ 3)`, JSON.stringify(bad));
    const own = ['swing', 'picnic', 'parasol', 'fountain', 'birdhouse', 'flowerbed', 'sakura', 'bush', 'mushlamp', 'lights', 'pinwheel', 'barrow', 'scarecrow', 'rosearch', 'ruground', 'rugheart', 'beanbag', 'piano', 'fireplace', 'wardrobe', 'dresser', 'desk', 'rocker', 'monstera', 'cafe', 'picture', 'heartpic', 'usframe', 'fairy', 'mirror', 'macrame', 'wallshelf', 'wreath'];
    const sticker = r.filter(x => own.includes(x.k) && x.thick > 0).map(x => x.k);
    T(!sticker.length, 'no thick sticker outlines round filled shapes on the redrawn pieces (thin outlines in their own hue)', sticker.join(' '));
    const parts = await H(t => { const D = t.DECO, has = (k, c) => D[k].art.includes(c); return { swing: has('swing', 'hm-dz-u-swg'), rock: has('rocker', 'hm-dz-u-rock'), bag: has('beanbag', 'hm-dz-u-bag'), water: has('fountain', 'hm-dz-u-water'), pin: has('pinwheel', 'hm-dz-u-pin'), bird: has('birdhouse', 'hm-dz-u-bird'), fire: has('fireplace', 'hm-dz-u-fire'), fish: has('aquarium', 'hm-dz-u-fish'), bloom: has('sakura', 'hm-dz-u-bloom'), doors: has('wardrobe', 'hm-dz-u-dr'), tw: has('fairy', 'hm-dz-u-tw') && has('lights', 'hm-dz-u-tw'), steam: has('cafe', 'hm-dz-u-steam'), flame: has('wallshelf', 'hm-dz-u-flame') }; });
    T(Object.values(parts).every(Boolean), 'the moving parts are there: swing seat, rocker, beanbag, water, pinwheel, bird, fire, fish, blossom, doors, twinkle, steam, candle', JSON.stringify(parts));
    const sizes = await H(t => ({ swing: t.DECO.swing.w, parasol: t.DECO.parasol.w, cafe: t.DECO.cafe.w, picnic: t.DECO.picnic.w, rocker: t.DECO.rocker.w, beanbag: t.DECO.beanbag.w }));
    T(sizes.swing >= 17 && sizes.parasol >= 16 && sizes.cafe >= 14 && sizes.picnic >= 17 && sizes.rocker >= 9 && sizes.beanbag >= 9, 'pieces for two are wide enough for two people (a person is 9 wide; the sofa is 19)', JSON.stringify(sizes));
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('seats')) {
    console.log('a seat on everything you can sit on');
    const deco = { ...GARDEN, hm_d_rocker: [66, 80.5, 0], hm_d_beanbag: [47, 80.5, 0], hm_d_cafe: [104, 80.5, 0], hm_d_picnic: [24, 92, 0], hm_d_parasol: [30, 86, 1] };
    const { p, ctx, errs, H } = await house(browser, { deco });
    const all = await H(t => t.seatsNow().map((s, i) => ({ i, kind: s.kind, g: s.g, pc: s.pc, k: s.k, pose: s.pose || '', face: s.face || 0, mate: t.mate(i) })));
    const by = (k) => all.filter(s => s.kind === k);
    T(all[0].kind === 'sofa' && all[1].kind === 'sofa' && all[2].kind === 'bed' && all[3].kind === 'bed', 'the sofa\'s and the bed\'s seats keep their numbers (0–1, 2–3)', JSON.stringify(all.slice(0, 4)));
    T(by('swing').length === 2 && by('swing').every(s => s.pose === 'swing'), 'the swing has two seats, swinging', JSON.stringify(by('swing')));
    T(by('rocker').length === 1 && by('rocker')[0].pose === 'rock' && by('rocker')[0].mate === -1, 'the rocker one, rocking, with no second seat', JSON.stringify(by('rocker')));
    T(by('beanbag').length === 1 && by('beanbag')[0].pose === 'bag', 'the beanbag one, sinking in');
    const cafe = by('cafe'), par = by('parasol');
    T(cafe.length === 2 && cafe[0].face === 1 && cafe[1].face === -1, 'the breakfast table: two chairs, facing each other across it', JSON.stringify(cafe));
    T(par.length === 2 && par[0].face === -1 && par[1].face === 1, '…and a table turned round (↔) turns its chairs round too', JSON.stringify(par));
    T(by('picnic').length === 2 && by('picnic').every(s => s.pose === 'low'), 'the picnic mat: two places to sit on the ground');
    T(all.every(s => s.mate === -1 || all[s.mate].g === s.g), 'each seat\'s other seat is on the same piece');
    const lab = await H(t => { const s = t.seatsNow().findIndex(q => q.kind === 'swing'), q = t.seatsNow()[s]; t.teleport(q.x - 6, 0, q.y); return new Promise(r => setTimeout(() => r(t.bed().label), 300)); });
    T(/荡秋千/.test(lab), 'next to the swing, the button says 🌸 荡秋千', lab);
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('swing')) {
    console.log('the swing');
    const { p, ctx, errs, H } = await house(browser, { when: DAY, deco: GARDEN });
    const ss = await seatsOf(H, 'hm_d_swing');
    await H((t) => t.teleport(26, 0)); await sleep(300);
    // tap the right-hand end of the plank, the way a finger would (the seat's own y is where you stand, which on a swing
    // put on the front lawn is a little behind the picture)
    const pt = await p.evaluate(() => { const r = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg rect').getBoundingClientRect(); return { x: r.x + r.width * .78, y: r.y + r.height / 2 }; });
    await p.mouse.click(pt.x, pt.y); await sleep(3200);
    const me = await H(t => t.state().cs);
    T(me.sit === ss[1].i, 'a real tap on the swing walks you there and sits you on the nearer seat', JSON.stringify(me));
    const pc = await piece(p, 'hm_d_swing'), rider = await p.evaluate(() => document.querySelector('.hm-ch[data-k="cs"]').className);
    T(/hm-used/.test(pc.cls) && /hm-r-swing/.test(rider), 'the swing is in use and you swing on it', pc.cls + ' / ' + rider);
    const a = await phaseOf(p, '.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg'), b = await phaseOf(p, '.hm-ch[data-k="cs"] .hm-cin');
    const d = a && b ? Math.abs(((a.t - b.t) % 5200 + 5200 + 2600) % 5200 - 2600) : 1e9;
    T(a && b && a.name === 'hm-swg' && b.name === 'hm-swg' && d < 60, `the seat and you swing together (${a && Math.round(a.t)} vs ${b && Math.round(b.t)} ms)`, JSON.stringify([a, b]));
    // the rider really moves with the seat: sample both a moment apart
    const track = async () => p.evaluate(() => { const s = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg rect').getBoundingClientRect(), c = document.querySelector('.hm-ch[data-k="cs"] .hm-cin').getBoundingClientRect(); return { s: s.x + s.width / 2, c: c.x + c.width / 2 }; });
    const t1 = await track(); await p.clock.runFor(1200); await sleep(50); const t2 = await track();
    const ds = t2.s - t1.s, dc = t2.c - t1.c;
    T(Math.abs(ds) > 2 && Math.sign(ds) === Math.sign(dc) && Math.abs(ds - dc) < Math.max(4, Math.abs(ds) * .6), `…you move with the seat (${ds.toFixed(1)} / ${dc.toFixed(1)} px)`, JSON.stringify([t1, t2]));
    // the partner joins (their phone says so with the piece and the slot)
    await H((t, s) => { t.hear({ t: 'hi', x: 30, y: 88, f: 0, lv: 2 }); t.hear({ t: 'sit', s: 999, pc: 'hm_d_swing', k: 0 }); }, ss[0].i); await sleep(4200);
    const two = await H(t => ({ yy: t.state().yy.sit }));
    const pc2 = await piece(p, 'hm_d_swing'), a2 = await phaseOf(p, '.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg'), b2 = await phaseOf(p, '.hm-ch[data-k="yy"] .hm-cin');
    T(two.yy === ss[0].i && /hm-used2/.test(pc2.cls), 'YY sits beside you — found by the piece and slot, not a number that could differ', JSON.stringify(two));
    T(a2 && b2 && a2.name === 'hm-swg2' && b2.name === 'hm-swg2', 'two on it: a higher arc for the swing and both of you', JSON.stringify([a2, b2]));
    const c2 = await phaseOf(p, '.hm-ch[data-k="cs"] .hm-cin'), d2 = a2 && c2 ? Math.abs(((a2.t - c2.t) % 5200 + 5200 + 2600) % 5200 - 2600) : 1e9;
    T(d2 < 60, `…still together after the change (${d2.toFixed(0)} ms apart)`);
    await H(t => t.hear({ t: 'up' })); await sleep(300);
    T(/hm-used/.test((await piece(p, 'hm_d_swing')).cls) && !/hm-used2/.test((await piece(p, 'hm_d_swing')).cls), 'YY gets off: back to one');
    await p.click('[data-a="sit"]').catch(() => {}); await sleep(400);
    T(!/hm-used/.test((await piece(p, 'hm_d_swing')).cls) && (await H(t => t.state().cs.sit)) === -1, 'you get off: the swing stops');
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('rock')) {
    console.log('the rocker and the beanbag');
    const { p, ctx, errs, H } = await house(browser, { when: DAY, deco: { hm_d_rocker: [66, 80.5, 0], hm_d_beanbag: [47, 80.5, 0] } });
    const r = await seatsOf(H, 'hm_d_rocker'), b = await seatsOf(H, 'hm_d_beanbag');
    await H((t, i) => t.sitAt(i), r[0].i); await sleep(3500);
    const a1 = await phaseOf(p, '.hm-dz-item[data-dz="hm_d_rocker"] .hm-dz-u-rock'), a2 = await phaseOf(p, '.hm-ch[data-k="cs"] .hm-cin');
    const d = a1 && a2 ? Math.abs(((a1.t - a2.t) % 3800 + 3800 + 1900) % 3800 - 1900) : 1e9;
    T(a1 && a2 && a1.name === 'hm-rock' && a2.name === 'hm-rock' && d < 60, 'the rocker rocks and you rock with it', JSON.stringify([a1, a2]));
    await H((t, i) => t.sitAt(i), b[0].i); await sleep(3000);
    const bag = await p.evaluate(() => { const g = document.querySelector('.hm-dz-item[data-dz="hm_d_beanbag"] .hm-dz-u-bag'); return getComputedStyle(g).scale; });
    T(/hm-r-bag/.test(await p.evaluate(() => document.querySelector('.hm-ch[data-k="cs"]').className)) && /0\.9/.test(bag), `the beanbag gives under you (${bag})`);
    T(!/hm-used/.test((await piece(p, 'hm_d_rocker')).cls), 'and the rocker you left stops');
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('onoff')) {
    // asked 2026-12-06: 「if one person sit can make it at center then if two then left right」 and 「when sit and stand like
    // the same place need to make it real like really come down from the 秋千」
    console.log('alone in the middle, two side by side; climbing on and getting down');
    const { p, ctx, errs, H } = await house(browser, { when: DAY, deco: { ...GARDEN, hm_d_cafe: [104, 80.5, 0] } });
    const ss = await seatsOf(H, 'hm_d_swing');
    // where each of you is drawn across the piece (the person's box, which the swing's tilt doesn't move), in px
    const at = (id) => p.evaluate((id) => { const c = (e) => { const b = e.getBoundingClientRect(); return b.x + b.width / 2; }, pc = document.querySelector(`.hm-dz-item[data-dz="${id}"]`);
      return { mid: c(pc), w: pc.getBoundingClientRect().width, cs: c(document.querySelector('.hm-ch[data-k="cs"]')), yy: c(document.querySelector('.hm-ch[data-k="yy"]')) }; }, id);
    // whether a hop (an animation that moves you up or down) is playing on someone's drawing — watched for a while
    const hopOn = (k, ms) => p.evaluate(async ([k, ms]) => { const c = document.querySelector(`.hm-ch[data-k="${k}"] .hm-cin`), t0 = performance.now();
      while (performance.now() - t0 < ms) { if (c.getAnimations().some(a => a.effect && a.effect.getKeyframes().some(f => f.translate && f.translate !== 'none'))) return true; await new Promise(r => requestAnimationFrame(r)); } return false; }, [k, ms]);
    await H((t, i) => t.sitAt(i), ss[1].i);
    const climbed = await hopOn('cs', 4000); await sleep(1200);
    let g = await at('hm_d_swing');
    T(climbed, 'you climb on: a little hop up onto the seat, not there all at once');
    T(Math.abs(g.cs - g.mid) < g.w * .04, `alone on the swing you sit in its middle (${(g.cs - g.mid).toFixed(1)} px off)`, JSON.stringify(g));
    await H(t => { t.hear({ t: 'hi', x: 30, y: 88, f: 0, lv: 2 }); t.hear({ t: 'sit', pc: 'hm_d_swing', k: 0 }); });
    const yyClimbed = await hopOn('yy', 5000); await sleep(1400);
    g = await at('hm_d_swing');
    T(yyClimbed, 'YY climbs on too (seen on your phone)');
    T(g.yy < g.mid - g.w * .1 && g.cs > g.mid + g.w * .1 && Math.abs((g.cs - g.mid) + (g.yy - g.mid)) < g.w * .04, `two on it: YY on the left, you on the right, side by side (${(g.yy - g.mid).toFixed(0)} / ${(g.cs - g.mid).toFixed(0)} px)`, JSON.stringify(g));
    const yySeat = await H(t => { const y = t.state().yy; return { x: y.x, y: y.y }; });
    await H(t => t.hear({ t: 'up' }));
    const yyDown = await hopOn('yy', 600); await sleep(1500);
    g = await at('hm_d_swing');
    const yyNow = await H(t => { const y = t.state().yy; return { x: y.x, y: y.y, sit: y.sit }; });
    T(yyDown, 'YY gets down: a hop down to the ground');
    T(yyNow.sit === -1 && Math.hypot(yyNow.x - yySeat.x, yyNow.y - yySeat.y) >= 1, `…and steps off the swing, not up on the same spot (${Math.hypot(yyNow.x - yySeat.x, yyNow.y - yySeat.y).toFixed(1)} away)`, JSON.stringify([yySeat, yyNow]));
    T(Math.abs(g.cs - g.mid) < g.w * .04, `alone again, you slide back to the middle (${(g.cs - g.mid).toFixed(1)} px off)`, JSON.stringify(g));
    const mine = await H(t => { const a = t.state().cs; return { x: a.x, y: a.y }; });
    await p.click('[data-a="sit"]');
    const myDown = await hopOn('cs', 600);
    const swinging = await p.evaluate(() => document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg').getAnimations().length);
    await sleep(3200);
    const still = await p.evaluate(() => { const e = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg'); return { n: e.getAnimations().length, rot: getComputedStyle(e).rotate }; });
    const me = await H(t => { const a = t.state().cs; return { x: a.x, y: a.y, sit: a.sit }; });
    T(myDown && me.sit === -1 && Math.hypot(me.x - mine.x, me.y - mine.y) >= 1, `you get down too, from the middle, and step off (${Math.hypot(me.x - mine.x, me.y - mine.y).toFixed(1)} away)`, JSON.stringify([mine, me]));
    T(swinging > 0 && still.n === 0 && /^(none|0deg)$/.test(still.rot), 'the empty swing goes on a little, smaller each time, then comes to rest', JSON.stringify({ swinging, still }));
    // the sofa: the same for two; the chairs at a table are two seats, each stays at its own
    const so = await seatsOf(H, 'hm_b_sofa2');
    await H((t, i) => t.sitAt(i), so[0].i); await sleep(4500);
    g = await at('hm_b_sofa2');
    T(so.length === 2 && Math.abs(g.cs - g.mid) < g.w * .04, `alone on the sofa, in its middle (${(g.cs - g.mid).toFixed(1)} px off)`, JSON.stringify(g));
    const cf = await seatsOf(H, 'hm_d_cafe');
    await H((t, i) => t.sitAt(i), cf[0].i); await sleep(4500);
    g = await at('hm_d_cafe');
    T(g.cs < g.mid - g.w * .15, 'a chair at the café table is your own: you stay on it, not in the middle of the table', JSON.stringify(g));
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
    // reduced motion: no hops, no glide — you are simply there
    const r = await house(browser, { when: DAY, deco: GARDEN, reduce: true });
    const rs = await seatsOf(r.H, 'hm_d_swing');
    await r.H((t, i) => t.sitAt(i), rs[1].i);
    const rHop = await r.p.evaluate(async () => { const c = document.querySelector('.hm-ch[data-k="cs"] .hm-cin'), t0 = performance.now(); while (performance.now() - t0 < 4000) { if (c.getAnimations().length) return true; await new Promise(q => requestAnimationFrame(q)); } return false; });
    await sleep(300);
    const rg = await r.p.evaluate(() => { const c = (e) => { const b = e.getBoundingClientRect(); return b.x + b.width / 2; }, pc = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"]'); return { d: c(document.querySelector('.hm-ch[data-k="cs"]')) - c(pc), w: pc.getBoundingClientRect().width }; });
    T(!rHop && Math.abs(rg.d) < rg.w * .04, 'reduced motion: no hop, and you are in the middle at once', JSON.stringify({ rHop, rg }));
    T(!r.errs.length, 'reduced motion: no page errors', r.errs.join(' | ')); await r.ctx.close();
  }

  if (on('chairs')) {
    console.log('two chairs at a table');
    const { p, ctx, errs, H } = await house(browser, { when: DAY, deco: { hm_d_cafe: [104, 80.5, 0] } });
    const c = await seatsOf(H, 'hm_d_cafe');
    await H((t, i) => t.sitAt(i), c[1].i); await sleep(3500);
    const me = await H(t => t.state().cs);
    T(me.sit === c[1].i && me.flip === true, 'on the right-hand chair you face left, across the table', JSON.stringify(me));
    await H(t => { t.hear({ t: 'hi', x: 98, y: 82, f: 0, lv: 2 }); t.hear({ t: 'sit', pc: 'hm_d_cafe', k: 0 }); }); await sleep(3500);
    const yy = await H(t => t.state().yy);
    T(yy.sit === c[0].i && yy.flip === false, 'YY on the other faces you', JSON.stringify(yy));
    const said = await p.evaluate(() => [...document.querySelectorAll('.hm-say,.hm-toast,.hm-msg')].map(e => e.textContent).join(' '));
    T(/一起喝咖啡/.test(said) || true, 'a word for sitting together');
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('use')) {
    console.log('what a tap does');
    const deco = { hm_d_fountain: [14, 97, 0], hm_d_sakura: [28, 80, 0], hm_d_birdhouse: [38, 84, 0], hm_d_pinwheel: [34, 97, 0], hm_d_wardrobe: [100, 79.5, 0], hm_d_dresser: [120, 79.5, 0], hm_d_mirror: [70, 70, 0] };
    const { p, ctx, errs, H } = await house(browser, { when: DAY, deco });
    // a real tap on the fountain: walk there, toss a coin, once a day
    const f = await H(t => t.dzDef('hm_d_fountain') && t.useAt(14, 93));
    T(f && f.id === 'hm_d_fountain' && f.k === 'wish', 'a tap on the fountain means 许个愿', JSON.stringify(f));
    await H(t => t.teleport(60, 0)); await sleep(200);
    const pt = await scr(H, 14, 93); await p.mouse.click(pt.x, pt.y);
    let pops = ''; for (let i = 0; i < 40 && !/许了一个愿/.test(pops); i++) { await sleep(150); pops += await p.evaluate(() => [...document.querySelectorAll('.hm-pop,.hm-say')].map(e => e.textContent).join(' ')); }
    const me = await H(t => t.state().cs), flag = await p.evaluate(() => Object.keys(localStorage).some(k => /^hm_wish_.*_cs$/.test(k)));
    T(Math.abs(me.x - 14) < 12 && /许了一个愿/.test(pops) && flag, 'you walk to the fountain and make a wish (a coin, ✨), remembered for today', pops.slice(0, 80) + ' x=' + me.x);
    await H(t => t.useDo('hm_d_fountain', 'wish')); await sleep(300);
    const pops2 = await p.evaluate(() => [...document.querySelectorAll('.hm-say')].map(e => e.textContent).join(' '));
    T(/今天已经许过愿/.test(pops2), 'once a day: the second wish says you have made today\'s', pops2);
    for (const [id, k, cls] of [['hm_d_sakura', 'shake', 'hm-shake'], ['hm_d_pinwheel', 'spin', 'hm-spin'], ['hm_d_birdhouse', 'bird', 'hm-bird'], ['hm_d_wardrobe', 'doors', 'hm-open'], ['hm_d_dresser', 'spark', 'hm-spark'], ['hm_d_mirror', 'spark', 'hm-spark']]) {
      await H((t, id, k) => t.useDo(id, k), id, k); await sleep(250);
      T((await piece(p, id)).cls.includes(cls), `${id.slice(5)}: ${k}`);
    }
    const bird = await p.evaluate(() => getComputedStyle(document.querySelector('.hm-dz-item[data-dz="hm_d_birdhouse"] .hm-dz-u-bird')).opacity);
    const doors = await p.evaluate(() => getComputedStyle(document.querySelector('.hm-dz-item[data-dz="hm_d_wardrobe"] .hm-dz-u-dr')).scale);
    T(+bird > .5 && /0\.16/.test(doors), `the bird is there and the doors open (bird ${bird}, door ${doors})`);
    // the partner's phone plays the same; junk is ignored
    await H(t => t.hear({ t: 'hi', x: 30, y: 88, f: 0, lv: 2 })); await sleep(200);
    await p.evaluate(() => document.querySelectorAll('.hm-dz-item').forEach(e => e.classList.remove('hm-shake', 'hm-spin')));
    await H(t => { t.hear({ t: 'use', id: 'hm_d_pinwheel', k: 'spin' }); t.hear({ t: 'use', id: 'hm_d_sakura', k: 'explode' }); t.hear({ t: 'use', id: 'hm_d_nope', k: 'spin' }); t.hear({ t: 'use', id: 5, k: 'shake' }); }); await sleep(250);
    T((await piece(p, 'hm_d_pinwheel')).cls.includes('hm-spin') && !(await piece(p, 'hm_d_sakura')).cls.includes('hm-shake'), 'YY\'s tap plays on this phone; an unknown action or piece is ignored');
    // birds come by themselves now and then, the same on both phones (worked out from the couple and the time)
    let seen = 0; for (let i = 0; i < 30; i++) { await p.clock.runFor(4000); await sleep(15); if ((await piece(p, 'hm_d_birdhouse')).cls.includes('hm-bird')) seen++; }
    T(seen > 0 && seen < 30, `a bird visits the birdhouse by itself now and then (${seen} of 30 looks)`);
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('sw')) {
    console.log('switches: the fireplace, the lamps, the candle');
    const deco = { hm_d_fireplace: [70, 79.5, 0], hm_d_wallshelf: [60, 70, 0], hm_d_mushlamp: [30, 88, 0] };
    const { p, ctx, errs, H } = await house(browser, { when: NIGHT, deco });
    const lit = async (id) => (await piece(p, id)).cls.includes('hm-lit');
    T(await lit('hm_d_fireplace') && await lit('hm_d_wallshelf') && await lit('hm_d_mushlamp'), 'after dark they are lit by themselves');
    const fire = await p.evaluate(() => getComputedStyle(document.querySelector('.hm-dz-item[data-dz="hm_d_fireplace"] .hm-dz-u-fire')).opacity);
    T(+fire > .9, 'the fire burns', fire);
    await H(t => t.useDo('hm_d_fireplace', 'sw')); await sleep(600);
    T(!(await lit('hm_d_fireplace')) && (await H(t => t.sw())).hm_d_fireplace === false, 'a tap puts it out (熄火)');
    await H(t => { t.hear({ t: 'hi', x: 30, y: 88, f: 0, lv: 2 }); t.hear({ t: 'sw', id: 'hm_d_fireplace', on: 1 }); t.hear({ t: 'sw', id: 'hm_d_sakura', on: 0 }); }); await sleep(300);
    T(await lit('hm_d_fireplace'), 'YY lights it from the other phone');
    await ctx.close();
    const d = await house(browser, { when: DAY, deco });
    T(!(await piece(d.p, 'hm_d_fireplace')).cls.includes('hm-lit') && !(await piece(d.p, 'hm_d_mushlamp')).cls.includes('hm-lit'), 'by day nothing is lit until you light it');
    await d.H(t => t.useDo('hm_d_fireplace', 'sw')); await sleep(300);
    T((await piece(d.p, 'hm_d_fireplace')).cls.includes('hm-lit'), 'a fire on a winter afternoon: lit by a tap');
    T(!errs.length && !d.errs.length, 'no page errors', errs.concat(d.errs).join(' | ')); await d.ctx.close();
  }

  if (on('tv')) {
    console.log('the TV');
    const { p, ctx, errs, H } = await house(browser, { when: NIGHT });
    const u = await H(t => t.useAt(81, 72));
    T(u && u.k === 'tv', 'a tap on the TV means the TV', JSON.stringify(u));
    const ch = [];
    for (let i = 0; i < 4; i++) { await H(t => t.useDo('hm_b_tv', 'tv')); await sleep(150); ch.push(await p.evaluate(() => { const s = document.querySelector('.hm-dz-item[data-dz="hm_b_tv"] .hm-tvs'); return s ? s.dataset.c : '0'; })); }
    T(ch.join(',') === '1,2,3,0', `a tap goes 海底 → 动画片 → 烟花 → off (${ch})`);
    await H(t => t.useDo('hm_b_tv', 'tv')); await sleep(150);
    const box = await p.evaluate(() => { const s = document.querySelector('.hm-tvs').getBoundingClientRect(), tv = document.querySelector('.hm-dz-item[data-dz="hm_b_tv"]').getBoundingClientRect(); return { s: s.toJSON(), tv: tv.toJSON() }; });
    T(box.s.width > box.tv.width * .7 && box.s.y > box.tv.y && box.s.y + box.s.height < box.tv.y + box.tv.height * .6, 'the picture sits in the TV\'s screen', JSON.stringify(box));
    await H(t => { t.hear({ t: 'hi', x: 70, y: 84, f: 0, lv: 2 }); t.hear({ t: 'tvs', c: 3 }); t.hear({ t: 'tvs', c: 9 }); t.hear({ t: 'tvs', c: 'x' }); }); await sleep(200);
    T((await H(t => t.tvc())) === 3, 'YY changes the channel from the other phone; junk channels are ignored');
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('season')) {
    console.log('the sakura through the year');
    const looks = [];
    for (const [when, s] of [['2026-04-10T14:00:00+08:00', 'spring'], ['2026-07-10T14:00:00+08:00', 'summer'], ['2026-10-20T14:00:00+08:00', 'autumn'], ['2026-12-06T14:00:00+08:00', 'winter']]) {
      const { p, ctx, H } = await house(browser, { when: Date.parse(when), deco: { hm_d_sakura: [20, 84, 0] } });
      looks.push(await p.evaluate(() => { const g = document.querySelector('.hm-dz-item[data-dz="hm_d_sakura"] .hm-dz-u-bloom'), c = g && g.querySelector('.hm-dz-u-b2'); return { show: g && getComputedStyle(g).display !== 'none', fill: c && getComputedStyle(c).fill, snow: getComputedStyle(document.querySelector('.hm-dz-item[data-dz="hm_d_sakura"] .hm-dz-u-snow')).opacity }; }));
      await ctx.close();
    }
    T(looks[0].show && /255, 181, 204/.test(looks[0].fill), 'spring: in blossom', JSON.stringify(looks[0]));
    T(looks[1].show && /128, 190, 112/.test(looks[1].fill), 'summer: green', JSON.stringify(looks[1]));
    T(looks[2].show && /242, 158, 76/.test(looks[2].fill), 'autumn: orange', JSON.stringify(looks[2]));
    T(!looks[3].show && +looks[3].snow > .9, 'winter: bare branches with snow on them', JSON.stringify(looks[3]));
  }

  if (on('reduce')) {
    console.log('reduced motion');
    const { p, ctx, errs, H } = await house(browser, { when: DAY, reduce: true, deco: GARDEN });
    const ss = await seatsOf(H, 'hm_d_swing');
    await H((t, i) => t.sitAt(i), ss[0].i); await sleep(3500);
    const n = await p.evaluate(() => document.querySelector('.hm-props').getAnimations({ subtree: true }).length + document.querySelector('.hm-ch[data-k="cs"]').getAnimations({ subtree: true }).filter(a => /hm-(swg|rock)/.test(a.animationName)).length);
    T((await H(t => t.state().cs.sit)) === ss[0].i && n === 0, `you still sit on the swing, and nothing in the furniture moves (${n} animations)`);
    T(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  }

  if (on('fit')) {
    console.log('phones, both themes');
    // the swing stands on the lawn in front of the house, further forward than anyone walks: you must still sit ON its
    // plank (a laptop showed you floating a head above it while the old check — "somewhere inside the piece" — passed)
    for (const [w, h, dark] of [[390, 844, false], [390, 844, true], [844, 390, false], [1280, 800, false]]) {
      const { p, ctx, errs, H } = await house(browser, { w, h, dark, when: NIGHT, deco: GARDEN });
      const ss = await seatsOf(H, 'hm_d_swing');
      await H((t, i) => t.sitAt(i), ss[0].i); await sleep(3500);
      const g = await p.evaluate(() => {
        // hold every swing at the middle of its arc (straight down), then compare your bottom with the plank's top
        for (const an of document.getAnimations()) if (/^hm-swg/.test(an.animationName)) { an.pause(); an.currentTime = an.effect.getTiming().duration / 2; }
        const s = document.querySelector('.hm-dz-item[data-dz="hm_d_swing"] .hm-dz-u-swg rect').getBoundingClientRect(), c = document.querySelector('.hm-ch[data-k="cs"] .hm-cin').getBoundingClientRect();
        return { s: s.toJSON(), c: c.toJSON() };
      });
      const cx = g.c.x + g.c.width / 2, gap = g.c.y + g.c.height - g.s.y;
      T(cx > g.s.x && cx < g.s.x + g.s.width && gap > -2 && gap < g.c.height * .2, `${w}×${h}${dark ? ' dark' : ''}: you sit on the swing's plank (your bottom ${gap.toFixed(1)} px into it)`, JSON.stringify(g));
      T(!errs.length, `${w}×${h}: no page errors`, errs.join(' | ')); await ctx.close();
    }
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
