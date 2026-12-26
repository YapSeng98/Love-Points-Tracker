// 一起回家 level work (spec .claude/team/review/spec-levels.md, 2026-12-23), checked in the real app on one phone and on
// two local "phones" (two pages joined by a BroadcastChannel standing in for the couple's live channel: no backend, no
// accounts). One section per acceptance criterion:
//   2 the seesaw label and tips · 3 the new flags (and the same stars) · 4 the two new night pieces · 5 the 难度 dot
//   6 「我来带路」 (one phone, the pay rules, the boss, never on the endless road or a made level, a story level, two phones,
//     an old phone told to reopen) · 7 an old save (a guard: nothing about it may change) · 8 the counters stay on the phone
// Criterion 1 (the bot's time and hearts lost for all 50) is tools/coop-probe.js.
//   python3 -m http.server PORT   then   APP_URL=http://localhost:PORT/index.html node tools/coop-levels-test.js
//   ONLY=labels,flags,pieces,dot,guide,spots,two,old,counters runs some sections (spots = 6d, the review fixes; guide runs it too)
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (k) => !ONLY.length || ONLY.includes(k);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const BOT = fs.readFileSync(path.join(__dirname, 'coop-bot.js'), 'utf8');
const T_OUT = 20000;

// the table in spec-levels §1 (after the retune), by level id
const DIFF = { M1: 1, M2: 1, M3: 1, M4: 1, M5: 1, M6: 1, M7: 1, M8: 1, M9: 1, M10: 1, M11: 1, M12: 1, M13: 1, M14: 1, M15: 1,
  M16: 1, M17: 1, M18: 2, M19: 2, M20: 2, M21: 1, M22: 2, M23: 2, M24: 3, M25: 3, M31: 1, M32: 2, M33: 2, M34: 2, M35: 3,
  M36: 1, M37: 2, M38: 1, M39: 1, M40: 2, M41: 2, M42: 3, M43: 3, M44: 3, M45: 3, M46: 2, M47: 2, M48: 3, M49: 3, M50: 3,
  M26: 3, M27: 3, M28: 3, M29: 3, M30: 3 };
const WORD = ['', '轻松', '普通', '挑战'];
// v-118's levels: the pieces that hold each level's stars, in order (the 3 stars must stay the same 3, in the same order)
const STAR_PIECES = { M26: ['N_clouds', 'N_seesaw', 'N_float'], M27: ['D_lamps1', 'D_pair', 'D_clouds'], M32: ['G_hop', 'G_belt', 'G_relay'],
  M36: ['O_reef', 'O_bubble', 'O_pair'], M29: ['N_clouds2', 'N_seesaw2', 'cp'], M30: ['N_stars', 'boss'] };
const V118_SEQ = { M29: ['start', 'N_clouds2', 'N_seesaw2', 'cp', 'goal'], M30: ['start', 'N_stars', 'cp', 'boss', 'goal'] };
const V118_NIGHT_POOL = ['N_clouds', 'N_seesaw', 'N_float', 'D_lamps1', 'D_pair', 'D_clouds', 'N_clouds2', 'N_seesaw2', 'N_stars'];

async function demoPage(browser, { w = 390, h = 844, scheme = 'light', mobile = true, pet = 'dog', before = null, arg = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, colorScheme: scheme });
  await ctx.addInitScript((m) => { try { localStorage.setItem('theme_mode', m); } catch (e) {} }, scheme);   // the app's own light/dark setting (its default follows the clock)
  const p = await ctx.newPage();
  const errs = [], reqs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('request', r => reqs.push({ url: r.url(), body: r.postData() || '' }));
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => App.demoMode());
  await p.evaluate(async (pet) => {
    await App.quickEntry('c1');
    const d = JSON.parse(localStorage.getItem('love_score_data'));
    d.petName = pet ? '豆豆' : ''; d.petSpecies = pet || ''; d.petBase = 0;
    localStorage.setItem('love_score_data', JSON.stringify(d));
    for (const k of Object.keys(localStorage)) if (/^cg_|^cgb_|^mg_done_|^gc_/.test(k)) localStorage.removeItem(k);
    // the app's own toasts, as they appear
    window.__toasts = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); }).observe(document.body, { childList: true });
  }, pet);
  await p.evaluate(() => App.demoMode());
  if (before) await p.evaluate(before, arg);
  return { p, ctx, errs, reqs };
}
const openCoop = async (p) => { await p.evaluate(() => App.openCoop('home')); await p.waitForFunction(() => document.querySelector('.cg-home .cg-mode'), null, { timeout: T_OUT }); };
const ids = (p) => p.evaluate(() => Object.fromEntries(CoopGames.test.LEVELS.map((L, i) => [L.id, i])));
const allOpen = () => localStorage.setItem('cg_save3_cs', JSON.stringify({ unlocked: 50, best: {} }));
const guideOn = (p, re) => p.waitForFunction((re) => { const g = document.querySelector('.cg-guide'); return !!g && !g.hidden && !g.classList.contains('cg-gt') && new RegExp(re).test(g.textContent); }, re, { timeout: T_OUT }).then(() => true, () => false);
// in a level started by the tests (G.test: the page steps it): put both in piece `pid` (its k-th tile) and lose n hearts
const inPiece = (p, i, pid, n = 3, at = 4) => p.evaluate(([i, pid, n, at]) => {
  const T = CoopGames.test, G = T.G;
  if (i != null) T.start(i, 'duo');
  const L = G.L, k = L.spec.seq.indexOf(pid), c = L.chunks[k];
  T.tp(0, c.x0 + at, 11 - 1.18 - 0.02); T.tp(1, c.x0 + at + 1.5, 11 - 1.18 - 0.02);
  for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
  for (let h = 0; h < n; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
  return { k, x0: c.x0, w: c.ch.w, next: L.chunks[k + 1] ? { x0: L.chunks[k + 1].x0, w: L.chunks[k + 1].ch.w, id: L.chunks[k + 1].ch.id } : null, hp: G.hp };
}, [i, pid, n, at]);
const hurtN = (p, n) => p.evaluate((n) => { const T = CoopGames.test; for (let h = 0; h < n; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); } return T.G.hp; }, n);
const where = (p) => p.evaluate(() => { const T = CoopGames.test, G = T.G; for (let s = 0; s < 150; s++) T.stepFn(T.STEP); return G.players.map(q => ({ cx: q.x + q.w / 2, g: q.grounded, dead: q.dead > 0 })); });
// stand both at the door and let the app finish the level the way it does in play (not a test level: it pays)
async function finish(p, prep) {
  await p.evaluate((prep) => {
    const T = CoopGames.test, G = T.G; T.set('test', false);
    if (prep) { if (prep.stars) G.stars = prep.stars.slice(); if (prep.time != null) G.time = prep.time; }
    const d = G.L.door.x; T.tp(0, d - 0.8, 9.82); T.tp(1, d - 0.2, 9.82);
  }, prep || null);
  return p.waitForFunction(() => CoopGames.test.G.state === 'result' && document.querySelector('.cg-panel [data-r="pay"]'), null, { timeout: T_OUT }).then(() => true, () => false);
}
const ledger = (p) => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('love_score_data')); return Object.values(d.entries).flat().filter(e => /一起回家/.test(e.desc || '')).map(e => `${e.charId}:${e.pts}:${e.desc}`); });

(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });

  if (want('labels')) {
    console.log('\n2. The seesaw: 「新」 and its tip on M38 (where it is first met), a night tip on M26');
    const { p, ctx, errs } = await demoPage(browser, { before: allOpen });
    await openCoop(p); const I = await ids(p);
    await p.evaluate(() => CoopGames.test.ui('free', 6));
    const m38 = await p.evaluate((i) => (document.querySelector(`.cg-lv[data-i="${i}"]`) || {}).textContent || '', I.M38);
    await p.evaluate(() => CoopGames.test.ui('free', 9));
    const m26 = await p.evaluate((i) => (document.querySelector(`.cg-lv[data-i="${i}"]`) || {}).textContent || '', I.M26);
    ok(/新：跷跷板/.test(m38) && !/跷跷板/.test(m26), `M38's card says 「新：跷跷板」, M26's doesn't (M38: 「${m38.replace(/\s+/g, ' ').trim()}」 · M26: 「${m26.replace(/\s+/g, ' ').trim()}」)`);
    const intro = async (i) => {
      await p.click(`.cg-lv[data-i="${i}"]`);
      await p.waitForFunction(() => document.querySelector('.cg-panel h2'), null, { timeout: T_OUT });
      const r = await p.evaluate(() => ({ h3: (document.querySelector('.cg-panel h3') || {}).textContent || '', text: document.querySelector('.cg-panel').textContent }));
      await p.evaluate(() => CoopGames.test.closeStage());
      return r;
    };
    const t26 = await intro(I.M26);
    await p.evaluate(() => CoopGames.test.ui('free', 6));
    const t38 = await intro(I.M38);
    ok(t38.h3 === '跷跷板' && /低的那头/.test(t38.text), `the first play of M38 shows the seesaw tip (「${t38.h3}」)`);
    ok(t26.h3 !== '跷跷板' && /夜/.test(t26.h3) && /旗子/.test(t26.text), `the first play of M26 shows the new night tip (「${t26.h3}」)`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('flags')) {
    console.log('\n3. New flags in M26, M27, M32 and M36: out of hearts after the flag → 「从旗子那里再来」, from there; the same stars');
    const { p, ctx, errs } = await demoPage(browser, { before: allOpen });
    await openCoop(p); const I = await ids(p);
    for (const id of ['M26', 'M27', 'M32', 'M36']) {
      const r = await p.evaluate((i) => {
        const T = CoopGames.test, G = T.G; T.start(i, 'duo');
        const L = G.L, seq = L.spec.seq, n = seq.indexOf('cp');
        const out = { seq: seq.join(' '), stars: L.spec.stars.map(k => seq[k]), items: L.items.filter(it => it.type === 'star').sort((a, b) => a.n - b.n).map(it => L.chunks[L.chunkOf[Math.floor(it.x)]].ch.id), n };
        if (n < 0) return out;
        const c = L.chunks[n], k = L.cps.find(q => q.x >= c.x0 && q.x < c.x0 + c.ch.w);
        out.after = seq[n - 1]; out.kx = k.x;
        T.tp(0, k.x - 0.8, k.y - 1.2); T.tp(1, k.x - 0.1, k.y - 1.2);
        for (let s = 0; s < 60; s++) T.stepFn(T.STEP);
        out.flag = k.on && !!G.cpSnap;
        for (let h = 0; h < 5; h++) { T.hurt(); T.stepFn(T.STEP); }
        for (let s = 0; s < 240 && G.state !== 'fail'; s++) T.stepFn(T.STEP);
        out.state = G.state;
        return out;
      }, I[id]);
      if (r.n < 0) { ok(false, `${id}: a flag (${r.seq})`); continue; }
      const btn = await p.waitForFunction(() => document.querySelector('.cg-panel [data-a="cp"]'), null, { timeout: T_OUT }).then(() => true, () => false);
      let back = null;
      if (btn) {
        await p.click('.cg-panel [data-a="cp"]');
        back = await p.evaluate(() => { const T = CoopGames.test, G = T.G; for (let s = 0; s < 30; s++) T.stepFn(T.STEP); return { st: G.state, x: G.players.map(q => q.x + q.w / 2), hp: G.hp }; });
      }
      const same = JSON.stringify(r.stars) === JSON.stringify(STAR_PIECES[id]) && JSON.stringify(r.items) === JSON.stringify(STAR_PIECES[id]);
      ok(r.flag && btn && back && back.x.every(x => Math.abs(x - r.kx) < 1.2) && back.hp === 5 && same,
        `${id}: a flag after ${r.after}; out of hearts there → 「从旗子那里再来」 starts both at it with 5 hearts; its 3 stars are still ${STAR_PIECES[id].join(', ')} in that order (${r.seq} · stars in ${r.items.join(', ')})`);
    }
    const tot = await p.evaluate(() => {
      const T = CoopGames.test, out = {};
      for (const id of ['M29', 'M30']) { const i = T.LEVELS.findIndex(L => L.id === id); T.start(i, 'duo'); const L = T.G.L; out[id] = { stars: L.spec.stars.map(k => L.spec.seq[k]), n: L.spec.stars.length }; }
      T.closeStage(); return { out, total: T.LEVELS.reduce((n, L) => n + L.stars.length, 0) };
    });
    ok(JSON.stringify(tot.out.M29.stars) === JSON.stringify(STAR_PIECES.M29) && JSON.stringify(tot.out.M30.stars) === JSON.stringify(STAR_PIECES.M30) && tot.out.M30.n === 2 && tot.total === 149,
      `M29 and M30 keep their stars (M30 still 2), ⭐ total still 149 (${tot.total})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('pieces')) {
    console.log('\n4. One new night piece each in M29 and M30, no piece in two levels; the bot clears every changed level');
    const { p, ctx, errs } = await demoPage(browser, { w: 1000, h: 640, mobile: false });
    await openCoop(p);
    const r = await p.evaluate(([v29, v30]) => {
      const T = CoopGames.test, L = T.LEVELS, G = T.G;
      const lv = (id) => L.find(q => q.id === id), added = (id, old) => lv(id).seq.filter(x => !old.includes(x));
      // among the 50 no piece is in two levels; the story's levels reuse plain platforming (P_*) by design (CLAUDE.md §7.33),
      // so there the new pieces are checked to be in no other level
      const by = {}, all = {};
      for (const q of L) for (const id of new Set(q.seq)) if (!['start', 'goal', 'cp'].includes(id)) (by[id] = by[id] || []).push(q.id);
      for (const q of [...L, ...T.STORY_LV]) for (const id of new Set(q.seq)) (all[id] = all[id] || []).push(q.id);
      const dup = Object.entries(by).filter(([, v]) => v.length > 1).map(([k, v]) => `${k}:${v.join('/')}`);
      const once = ['N_cannon', 'N_fire'].map(id => `${id}:${(all[id] || []).join('/')}`);
      const a29 = added('M29', v29), a30 = added('M30', v30), mech = {};
      for (const [id, pid] of [['M29', a29[0]], ['M30', a30[0]]]) {
        if (!pid) continue;
        T.start(L.indexOf(lv(id)), 'duo');
        const n = G.L.spec.seq.indexOf(pid);
        mech[id] = { world: G.L.world.key, dark: !!G.L.spec.dark, cannons: G.L.cannons.filter(c => c.ch === n).length, jets: G.L.jets.filter(j => j.ch === n).length, boxes: G.L.boxes.filter(b => G.L.chunkOf[Math.floor(b.x)] === n).length, lamps: G.L.lamps.length };
      }
      T.closeStage();
      return { a29, a30, dup, once, mech, pool: T.endless.POOL[9].slice() };
    }, [V118_SEQ.M29, V118_SEQ.M30]);
    ok(r.a29.length === 1 && r.mech.M29 && r.mech.M29.world === 'night' && r.mech.M29.dark && r.mech.M29.cannons === 1,
      `M29 has one new piece (${r.a29.join(', ')}): a cannon in the dark ${JSON.stringify(r.mech.M29 || {})}`);
    ok(r.a30.length === 1 && r.mech.M30 && r.mech.M30.world === 'night' && r.mech.M30.jets >= 2 && r.mech.M30.boxes === 1,
      `M30 has one new piece (${r.a30.join(', ')}), before the boss: fire vents and the box at night ${JSON.stringify(r.mech.M30 || {})}`);
    ok(!r.dup.length && r.once.join(' ') === 'N_cannon:M29 N_fire:M30', `no piece is in two of the 50 levels, and the new ones are in no story level either (${r.once.join(' ')})${r.dup.length ? ' — twice: ' + r.dup.join(' ') : ''}`);
    ok(JSON.stringify(r.pool) === JSON.stringify(V118_NIGHT_POOL), `the endless road's night pieces are unchanged (its seeds give the same roads): ${r.pool.join(' ')}`);
    await p.addScriptTag({ content: BOT });
    const res = [];
    for (const id of ['M26', 'M27', 'M29', 'M30', 'M32', 'M36']) for (const [mode, god] of [['duo', true], ['solo', true], ['duo', false]]) {
      res.push(Object.assign({ id, mode, god }, await p.evaluate(([id, mode, god]) => { const i = CoopGames.test.LEVELS.findIndex(L => L.id === id); const r = window.__bot.play(i, god, mode); delete r.trace; return r; }, [id, mode, god])));
    }
    const bad = res.filter(x => x.god && !x.ok), hits = res.filter(x => !x.god);
    ok(!bad.length, `the bot finishes M26, M27, M29, M30, M32, M36 for two people and for one playing both${bad.length ? ' — stuck: ' + bad.map(x => `${x.id}/${x.mode}@${x.chunk}(${x.why})`).join(', ') : ''}`);
    ok(hits.filter(x => x.ok).length >= hits.length - 1, `with real hits (never dodging) it still finishes ${hits.filter(x => x.ok).length}/${hits.length} (${hits.map(x => `${x.id}:${x.ok ? 'hp' + x.hp : 'stuck@' + x.chunk}`).join(' ')})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('dot')) {
    console.log('\n5. The 难度 dot on every card of 自由选关: dots and a word, the table\'s value, one line, the card no taller');
    for (const [w, h] of [[390, 844], [320, 568], [1366, 768]]) for (const scheme of ['light', 'dark']) {
      const { p, ctx, errs } = await demoPage(browser, { w, h, scheme, mobile: w < 1000, before: allOpen });
      await openCoop(p);
      const out = { bad: [], seen: 0, theme: '' };
      for (let k = 0; k < 10; k++) {
        await p.evaluate((k) => CoopGames.test.ui('free', k), k);
        const r = await p.evaluate(() => [...document.querySelectorAll('.cg-lv[data-i]')].map(b => {
          const i = +b.dataset.i, L = CoopGames.test.LEVELS[i], df = b.querySelector('.df');
          if (!df) return { id: L.id, none: true };
          const card = b.getBoundingClientRect(), d = df.getBoundingClientRect(), st = b.querySelector('.sd > span').getBoundingClientRect();
          df.style.display = 'none'; const h2 = b.getBoundingClientRect().height; df.style.display = '';
          return { id: L.id, txt: df.textContent.replace(/\s+/g, ' ').trim(), d: +df.dataset.d, lines: df.getClientRects().length, dh: d.height, inside: d.left >= card.left - 0.5 && d.right <= card.right + 0.5, same: Math.abs(d.top - st.top) < 7, grew: card.height - h2 };
        }));
        out.theme = await p.evaluate(() => document.documentElement.dataset.theme);
        for (const c of r) {
          out.seen++;
          const want = DIFF[c.id], word = `${'●'.repeat(want)} ${WORD[want]}`;
          if (c.none) out.bad.push(`${c.id}: no dot`);
          else if (c.d !== want || c.txt !== word) out.bad.push(`${c.id}: 「${c.txt}」 (want 「${word}」)`);
          else if (c.lines !== 1 || c.dh > 20 || !c.inside || !c.same || c.grew > 0.5) out.bad.push(`${c.id}: lines ${c.lines}, h ${c.dh.toFixed(1)}, inside ${c.inside}, beside the stars ${c.same}, card +${c.grew.toFixed(1)}px`);
        }
      }
      ok(out.seen === 50 && !out.bad.length && !errs.length, `${w}×${h} ${scheme} (${out.theme}): ${out.seen} cards, each with its dots and word, matching the table, on one line beside the stars, inside the card, not growing it${out.bad.length ? ' — ' + out.bad.slice(0, 6).join(' | ') : ''}${errs.length ? ' · errors ' + errs[0] : ''}`);
      await ctx.close();
    }
  }

  if (want('guide')) {
    console.log('\n6. 「我来带路」 on one phone');
    const { p, ctx, errs } = await demoPage(browser, { before: allOpen });
    await openCoop(p); const I = await ids(p);
    // the offer, 好呀, both at the next piece
    const at = await inPiece(p, I.M27, 'D_pair');
    const shown = await guideOn(p, '豆豆：卡住了？我来带路');
    const btns = await p.evaluate(() => [...document.querySelectorAll('.cg-guide button')].map(b => { const r = b.getBoundingClientRect(); return `${b.textContent}:${Math.round(r.height)}`; }));
    ok(shown && btns.length === 2 && /好呀/.test(btns[0]) && /不用/.test(btns[1]) && btns.every(b => +b.split(':')[1] >= 44), `3 hearts lost in M27's D_pair → 豆豆 asks 「卡住了？我来带路」 with 好呀 / 不用 (${btns.join(' ')} px tall)`);
    if (shown) await p.click('.cg-guide [data-g="yes"]');
    const toast = await p.evaluate(() => { const g = document.querySelector('.cg-guide'); return g && g.classList.contains('cg-gt') ? g.textContent : ''; });
    const pos = await where(p);
    ok(at.next && pos.every(q => q.cx >= at.next.x0 && q.cx < at.next.x0 + at.next.w && q.g && !q.dead), `好呀 → both stand at the next piece (${at.next && at.next.id} ${at.next && at.next.x0}–${at.next && at.next.x0 + at.next.w}: ${pos.map(q => q.cx.toFixed(1)).join(', ')})`);
    ok(/豆豆 带你们过了这一段/.test(toast), `…and it says so: 「${toast}」`);
    // 不用: offered again only after 3 more
    await inPiece(p, I.M27, 'D_pair');
    const again = await guideOn(p, '我来带路');
    if (again) await p.click('.cg-guide [data-g="no"]');
    await p.evaluate(() => { const T = CoopGames.test; T.G.hp = 5; T.stepFn(T.STEP); });   // (hearts back, so 3 more can be lost)
    await hurtN(p, 2);
    const two = await p.evaluate(() => !!(CoopGames.test.guide ? CoopGames.test.guide.state() : {}).offer);
    await hurtN(p, 1);
    const three = await guideOn(p, '我来带路');
    ok(again && !two && three, `不用 → not again after 2 more hearts lost, offered again after the 3rd`);
    // a level cleared with help: 🪙 +2 and its toast; no ★, no 最快, no point; the next level opens
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^cg_paid|^mg_done_|^gc_/.test(k)) localStorage.removeItem(k); window.__toasts = []; const G = CoopGames.test.G; delete G.save.best.M27; G.save.unlocked = 1; });
    const gc0 = await p.evaluate(() => App._gcTest().today);
    await inPiece(p, I.M27, 'D_pair');
    if (await guideOn(p, '我来带路')) await p.click('.cg-guide [data-g="yes"]');
    const done1 = await finish(p, { stars: [true, true, true], time: 30 });
    const r1 = await p.evaluate(() => ({ best: CoopGames.test.G.save.best.M27 || null, unlocked: CoopGames.test.G.save.unlocked, gc: App._gcTest().today, toasts: window.__toasts.slice(), pay: document.querySelector('.cg-panel [data-r="pay"]').textContent, stars: (document.querySelector('.cg-panel .stars') || {}).textContent, paid: App._cgPaidKeysTest('coop') }));
    const led1 = await ledger(p);
    ok(done1 && r1.stars === '🐾' && r1.gc - gc0 === 2 && r1.toasts.some(t => /🪙 \+2/.test(t)), `cleared with help (🐾 on the result): 🪙 +2 with its toast (「${r1.toasts.join(' / ')}」)`);
    ok(!r1.best && r1.stars === '🐾' && !r1.paid.includes('M27') && !led1.length && /不记星星/.test(r1.pay), `…no ★ and no 最快 saved, no love point (record ${JSON.stringify(r1.best)}, paid ${r1.paid.join(',') || '–'}, 「${r1.pay}」)`);
    ok(r1.stars === '🐾' && r1.unlocked >= I.M27 + 2, `…and the next level opens all the same (unlocked ${r1.unlocked}, M28 is #${I.M28 + 1})`);
    // later, without help: the +1
    await p.evaluate((i) => CoopGames.test.start(i, 'duo'), I.M27);
    const done2 = await finish(p);
    const r2 = await p.evaluate(() => ({ best: CoopGames.test.G.save.best.M27 || null, pay: document.querySelector('.cg-panel [data-r="pay"]').textContent }));
    await p.waitForFunction(() => /第一次通关 \+1/.test((document.querySelector('.cg-panel [data-r="pay"]') || {}).textContent || ''), null, { timeout: T_OUT }).catch(() => {});
    const led2 = await ledger(p);
    ok(done2 && r2.best && !led1.length && led2.length === 1 && /一起回家 · 10-2 萤火森林 通关/.test(led2[0]), `clearing M27 later without help pays the +1 the helped clear held back, and saves the record (before: ${led1.length} rows, after: ${led2.join(' | ')})`);
    // a record from before: a helped clear changes nothing in it
    await p.evaluate(() => { CoopGames.test.G.save.best.M27 = { t: 83, sm: [true, false, true], h: 2 }; });
    await inPiece(p, I.M27, 'D_pair');
    if (await guideOn(p, '我来带路')) await p.click('.cg-guide [data-g="yes"]');
    await finish(p, { stars: [true, true, true], time: 20 });
    const r3 = await p.evaluate(() => CoopGames.test.G.save.best.M27);
    ok(JSON.stringify(r3) === JSON.stringify({ t: 83, sm: [true, false, true], h: 2 }), `a helped clear with every star and a faster time leaves the old record as it was (${JSON.stringify(r3)})`);
    // the boss: a refill, once
    const b = await inPiece(p, I.M30, 'boss', 3, 6);
    const bo = await guideOn(p, '爱心补满');
    if (bo) await p.click('.cg-guide [data-g="yes"]');
    const hp1 = await p.evaluate(() => CoopGames.test.G.hp);
    const hp2 = await hurtN(p, 3);
    const no2 = await p.evaluate(() => { const T = CoopGames.test; for (let s = 0; s < 20; s++) T.stepFn(T.STEP); const g = document.querySelector('.cg-guide'); return !(T.guide ? T.guide.state() : {}).offer && (!g || g.hidden || g.classList.contains('cg-gt')) && !T.G.guided; });
    ok(bo && b.hp === 2 && hp1 === 5 && hp2 === 2 && no2, `on the boss: 3 hearts lost → the offer fills the hearts to 5 (${b.hp} → ${hp1}), once: 3 more lost (${hp2}) and no offer; it isn't a skip`);
    // never on the endless road, a made level
    const never = await p.evaluate(() => {
      const T = CoopGames.test, G = T.G, out = {};
      const lose = () => { for (let h = 0; h < 3; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); } for (let s = 0; s < 20; s++) T.stepFn(T.STEP); return { hp: G.hp, offer: !!(T.guide ? T.guide.state() : {}).offer }; };
      { const i = T.LEVELS.findIndex(L => L.id === 'M27'); T.start(i, 'duo'); const c = G.L.chunks[G.L.spec.seq.indexOf('D_pair')]; T.tp(0, c.x0 + 4, 9.8); T.tp(1, c.x0 + 5.5, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP); out.level = lose(); }   // the same in a level: offered
      T.startE(12345, 1, 'duo'); out.endless = lose();
      T.startR(6, 'duo', true); out.road2 = lose();
      const rows = Array.from({ length: 13 }, (_, r) => (r >= 11 ? '#' : '.').repeat(40)), enc = T.ed.enc(rows);
      T.startU({ id: 'u1', n: '测试', w: 0, r: enc, v: T.ed.hash(enc), s: 1, at: 1, by: 'cs' }, 'duo', false); out.made = lose();
      T.closeStage(); return out;
    });
    ok(never.level.offer && ['endless', 'road2', 'made'].every(k => never[k].hp === 2 && !never[k].offer), `3 hearts lost: offered in a level, never on the endless road, 两年的路 or a made level (${JSON.stringify(never)})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('guide')) {
    console.log('\n6b. A story level passed with help opens the next one on this phone; the chapter\'s photo still waits');
    const { p, ctx, errs } = await demoPage(browser);
    await openCoop(p);
    const k0 = await p.evaluate(() => CoopGames.test.SI);
    const s = await inPiece(p, k0, await p.evaluate((i) => { const T = CoopGames.test; T.start(i, 'duo'); const seq = T.G.L.spec.seq; return seq.find(id => !['start', 'cp', 'goal'].includes(id)); }, k0));
    if (await guideOn(p, '我来带路')) await p.click('.cg-guide [data-g="yes"]');
    const done = await finish(p);
    const r = await p.evaluate(() => { const T = CoopGames.test; T.closeStage(); T.ui('story'); const b = document.querySelector('.cg-lv[data-s="1"]'); return { best: T.G.save.best.S1 || null, g: ((T.stats ? T.stats() : {}).S1 || {}).g, open: !!b && !b.disabled, photos: document.querySelector('.cg-album .cg-lab').textContent }; });
    ok(s.next && done && !r.best && r.g === 1 && r.open && /0 \//.test(r.photos), `S1 passed with help: no record, the 2nd level of chapter 1 is open, photos still ${r.photos}`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('guide') || want('spots')) {
    console.log('\n6d. 「我来带路」 review fixes (2026-12-24): a place to stand in every piece, a partner hanging back, carried things, the net banner, the last heart');
    const { p, ctx, errs } = await demoPage(browser, { before: allOpen });
    await openCoop(p); const I = await ids(p);
    // M1: for every piece of all 74 levels, the spot exists and is in the piece's first 4 columns (ice counts as floor)
    const spots = await p.evaluate(() => {
      const T = CoopGames.test, G = T.G, bad = []; let n0 = 0;
      const all = [...T.LEVELS.map((L, i) => i), ...T.STORY_LV.map((L, k) => T.SI + k)];
      for (const i of all) {
        T.start(i, 'duo'); const L = G.L;
        for (let n = 1; n < L.chunks.length; n++) {
          if (L.chunks[n - 1].ch.id === 'boss') continue;
          n0++; const s = T.guide.spot(n), c = L.chunks[n];
          if (!s) bad.push(`${L.spec.id} ${c.ch.id}: none`); else if (s.x - c.x0 > 4) bad.push(`${L.spec.id} ${c.ch.id}: column ${s.x - c.x0 - 1}`);
        }
      }
      return { levels: all.length, pieces: n0, bad };
    });
    ok(spots.levels === 74 && spots.pieces > 200 && !spots.bad.length, `every piece of all ${spots.levels} levels (${spots.pieces} pieces) has a place to stand in its first 4 columns (${spots.bad.slice(0, 6).join(' · ') || 'all'})`);
    // M1 in play: M16 stuck in X_plate → the all-ice W_ice2; M17 stuck in W_icepit → W_portal1's first columns, not past its wall
    for (const [id, pid] of [['M16', 'X_plate'], ['M17', 'W_icepit']]) {
      const at = await inPiece(p, I[id], pid, 3, 2);
      const shown = await guideOn(p, '我来带路');
      if (shown) await p.click('.cg-guide [data-g="yes"]');
      const pos = await where(p), g = await p.evaluate(() => CoopGames.test.G.guided);
      ok(shown && g && at.next && pos.every(q => q.cx >= at.next.x0 && q.cx < at.next.x0 + 4 && q.g && !q.dead), `${id} stuck in ${pid} → 好呀 takes both to the first columns of ${at.next && at.next.id} (${at.next && at.next.x0}–${at.next && at.next.x0 + 4}: ${pos.map(q => q.cx.toFixed(1)).join(', ')})`);
    }
    // S1: one waits at the end of D_lamps1, the other loses 3 hearts in D_pair → the help is for D_pair, both go forward
    const lag = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), prev = L.chunks[k - 1], c = L.chunks[k], nx = L.chunks[k + 1];
      T.tp(1, prev.x0 + prev.ch.w - 1.6, 9.8); T.tp(0, c.x0 + 4, 9.8);
      for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      for (let h = 0; h < 3; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
      const o = T.guide.state().offer, before = G.players.map(q => q.x + q.w / 2);
      if (o) T.guide.yes();
      for (let s = 0; s < 60; s++) T.stepFn(T.STEP);
      return { offer: o && L.chunks[o.ch].ch.id, before, after: G.players.map(q => q.x + q.w / 2), nx: [nx.x0, nx.x0 + nx.ch.w], guided: G.guided };
    }, I.M27);
    ok(lag.offer === 'D_pair' && lag.after.every((x, j) => x >= lag.nx[0] && x < lag.nx[1] && x > lag.before[j]), `one waits in D_lamps1, the other loses 3 hearts in D_pair → offered for D_pair; 好呀 takes both forward (${lag.before.map(x => x.toFixed(1))} → ${lag.after.map(x => x.toFixed(1))}, next piece ${lag.nx.join('–')})`);
    // S1, the other way round: one waits in D_pair, the other is hit 3 times at the end of D_lamps1 → the help is for
    // D_lamps1; the one behind goes to D_pair's start, the one ahead isn't taken back
    const lag2 = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), prev = L.chunks[k - 1], c = L.chunks[k];
      T.tp(1, c.x0 + 4, 9.8); T.tp(0, prev.x0 + prev.ch.w - 2.5, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      for (let h = 0; h < 3; h++) { T.tp(0, prev.x0 + prev.ch.w - 2.5, 9.8); for (let s = 0; s < 30; s++) T.stepFn(T.STEP); T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
      const o = T.guide.state().offer, ahead = G.players[1].x + G.players[1].w / 2;
      if (o) T.guide.yes();
      for (let s = 0; s < 60; s++) T.stepFn(T.STEP);
      const q0 = G.players[0];
      return { offer: o && L.chunks[o.ch].ch.id, p1: [ahead, G.players[1].x + G.players[1].w / 2], p0: q0.x + q0.w / 2, x0: c.x0, guided: G.guided };
    }, I.M27);
    ok(lag2.offer === 'D_lamps1' && lag2.guided && Math.abs(lag2.p1[1] - lag2.p1[0]) < 1 && lag2.p0 >= lag2.x0 && lag2.p0 < lag2.x0 + 4, `one waits in D_pair, the other is hit 3 times at the end of D_lamps1 → offered for D_lamps1; the one behind is taken to D_pair's start (${lag2.p0.toFixed(1)}), the one ahead stays (${lag2.p1.map(x => x.toFixed(1)).join(' → ')})`);
    // …and when the one who fell has come back beside the one ahead (one phone), 好呀 has nobody to take: nothing is withheld
    const lag3 = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), prev = L.chunks[k - 1], c = L.chunks[k];
      T.tp(0, c.x0 + 4, 9.8); T.tp(1, prev.x0 + prev.ch.w - 1.6, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      for (let h = 0; h < 3; h++) { const hp = G.hp; T.tp(1, prev.x0 + prev.ch.w - 3, 14); for (let s = 0; s < 200 && G.hp === hp; s++) T.stepFn(T.STEP); for (let s = 0; s < 150; s++) T.stepFn(T.STEP); }   // (until back on your feet)
      const o = T.guide.state().offer, before = G.players.map(q => q.x + q.w / 2);
      if (o) T.guide.yes();
      for (let s = 0; s < 30; s++) T.stepFn(T.STEP);
      const g = document.querySelector('.cg-guide');
      return { offer: o && L.chunks[o.ch].ch.id, before, after: G.players.map(q => q.x + q.w / 2), guided: G.guided, toast: g && g.classList.contains('cg-gt') ? g.textContent : '' };
    }, I.M27);
    ok(lag3.offer === 'D_lamps1' && !lag3.guided && lag3.after.every((x, j) => Math.abs(x - lag3.before[j]) < 1) && /已经走过来了/.test(lag3.toast), `one falls 3 times in D_lamps1 and comes back beside the one in D_pair → 好呀 moves nobody back, nothing withheld (offer ${lag3.offer}, guided ${lag3.guided}, ${lag3.before.map(x => x.toFixed(1))} → ${lag3.after.map(x => x.toFixed(1))}), 「${lag3.toast}」`);
    // N1: S13's stove. Held: it comes along. Left in I1_intro: it is brought to the spot, since I1_step's ice still needs it.
    const S13 = await p.evaluate(() => CoopGames.test.SI + CoopGames.test.STORY_LV.findIndex(L => L.id === 'S13'));
    const stove = (hold) => p.evaluate(([i, hold]) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('I1_intro'), c = L.chunks[k], nx = L.chunks[k + 1], it = L.items.find(q => q.type === 'key' && q.col === 2);
      T.tp(0, hold ? it.x - 0.4 : c.x0 + 2, 9.8); T.tp(1, c.x0 + 1, 9.8);
      for (let s = 0; s < 60; s++) T.stepFn(T.STEP);
      const held0 = G.players[0].key === it;
      for (let h = 0; h < 3; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
      const o = T.guide.state().offer; if (o) T.guide.yes();
      for (let s = 0; s < 30; s++) T.stepFn(T.STEP);
      const out = { offer: o && L.chunks[o.ch].ch.id, held0, held: G.players.some(q => q.key === it), sx: it.x, nx: nx.x0, px: G.players.map(q => q.x + q.w / 2) };
      // N-a: then the one carrying it falls → the stove comes back at the spot, not to its old place behind it (where it
      // lands, the partner standing there may pick it up at once)
      const c0 = G.players.find(q => q.key === it);
      if (c0) { T.tp(c0.idx, c0.x, 14); for (let s = 0; s < 200 && it.held === c0.idx; s++) T.stepFn(T.STEP); out.dropX = it.held !== c0.idx ? it.x : null; }
      return out;
    }, [S13, hold]);
    const sh = await stove(true), sl = await stove(false);
    ok(sh.offer === 'I1_intro' && sh.held0 && sh.held && sh.px.every(x => x >= sh.nx), `S13: carrying the stove when the pet takes you past I1_intro → you still have it in I1_step (held ${sh.held0} → ${sh.held})`);
    ok(sh.dropX != null && sh.dropX >= sh.nx && sh.dropX < sh.nx + 4, `S13: …and when its carrier then falls, the stove comes back at the start of I1_step, not behind it (x ${sh.dropX == null ? '—' : sh.dropX.toFixed(1)}, I1_step from ${sh.nx})`);
    ok(sl.offer === 'I1_intro' && !sl.held0 && sl.sx >= sl.nx && sl.sx < sl.nx + 4, `S13: the stove left in I1_intro → brought to the start of I1_step, where its ice is (stove x ${sl.sx.toFixed(1)}, I1_step from ${sl.nx})`);
    // N-b: S1, both stuck in Q1_intro before its locks → Q1_intro's keys stay where they are: Q1_high has its own
    const s1 = await p.evaluate(() => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(T.SI + T.STORY_LV.findIndex(L => L.id === 'S1'), 'duo');
      const L = G.L, k = L.spec.seq.indexOf('Q1_intro'), c = L.chunks[k], nx = L.chunks[k + 1];
      T.tp(0, c.x0 + 2, 9.8); T.tp(1, c.x0 + 3, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      const keys = () => L.items.filter(q => q.type === 'key').map(q => `${q.col}@${q.x.toFixed(1)}`);
      const before = keys(), own = L.items.filter(q => q.type === 'key' && q.x >= nx.x0 && q.x < nx.x0 + nx.ch.w).length;
      for (let h = 0; h < 3; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
      const o = T.guide.state().offer; if (o) T.guide.yes();
      for (let s = 0; s < 30; s++) T.stepFn(T.STEP);
      return { offer: o && L.chunks[o.ch].ch.id, guided: G.guided, own, before, after: keys() };
    });
    ok(s1.offer === 'Q1_intro' && s1.guided && s1.own > 0 && s1.before.join() === s1.after.join(), `S1: taken past Q1_intro, whose keys stay put: Q1_high has its own (${s1.own}) (keys ${s1.before.join(' ')} → ${s1.after.join(' ')})`);
    // N-c: two hearts lost in the same frame, one in D_lamps1 and one in D_pair, each count on its own piece
    const two = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), prev = L.chunks[k - 1], c = L.chunks[k];
      T.tp(0, prev.x0 + prev.ch.w - 2.5, 9.8); T.tp(1, c.x0 + 4, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      const me = G.meIdx; G.meIdx = 1 - me; T.hurt(); G.meIdx = me; T.hurt();   // (both before the next frame)
      T.stepFn(T.STEP);
      const by = G.gd.by; return { a: by[k - 1] | 0, b: by[k] | 0, hp: G.hp };
    }, I.M27);
    ok(two.a === 1 && two.b === 1 && two.hp === 3, `two hearts lost in the same frame, in D_lamps1 and in D_pair → one on each piece (${JSON.stringify(two)})`);
    // N2: the bubble sits below the connection banner, not over it
    await inPiece(p, I.M27, 'D_pair');
    await guideOn(p, '我来带路');
    const ov = await p.evaluate(() => {
      const n = document.querySelector('.cg-net'), g = document.querySelector('.cg-guide'); n.hidden = false; n.textContent = '等 B 的网络…';
      const a = n.getBoundingClientRect(), b = g.getBoundingClientRect(); const r = { net: [a.top, a.bottom].map(Math.round), bubble: [b.top, b.bottom].map(Math.round), hid: g.hidden };
      n.hidden = true; return r;
    });
    ok(!ov.hid && ov.bubble[0] >= ov.net[1], `the 🐾 bubble is below the 「等…的网络」 banner, not over it (banner ${ov.net.join('–')}, bubble ${ov.bubble.join('–')})`);
    await p.evaluate(() => CoopGames.test.guide.no());
    // N3: the 3rd heart lost is the last one → offered on the next try as soon as you are back at that piece
    const last = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), c = L.chunks[k];
      G.hp = G.hpSeen = 3;   // (hpSeen too: else the 2 taken here would count as lost)
      T.tp(0, c.x0 + 4, 9.8); T.tp(1, c.x0 + 5.5, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP);
      for (let h = 0; h < 3; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); }
      const out = { hp: G.hp, state: G.state, offer0: !!T.guide.state().offer };
      T.start(i, 'duo'); for (let s = 0; s < 10; s++) T.stepFn(T.STEP);
      out.atStart = !!T.guide.state().offer;
      T.tp(0, c.x0 + 2, 9.8); T.tp(1, c.x0 + 3, 9.8); for (let s = 0; s < 20; s++) T.stepFn(T.STEP);
      const o = T.guide.state().offer; out.back = o ? L.chunks[o.ch].ch.id : null; out.hp2 = G.hp;
      return out;
    }, I.M27);
    const bub = await guideOn(p, '我来带路');
    ok(last.hp === 0 && !last.offer0 && !last.atStart && last.back === 'D_pair' && last.hp2 === 5 && bub, `the 3rd heart lost in D_pair was the last → next try: not at the start, offered as soon as you are back at D_pair, no heart lost first (${JSON.stringify(last)})`);
    await p.evaluate(() => CoopGames.test.guide.no());
    // N3: 2 lost in D_pair, a restart, 1 lost in D_lamps1, 1 more in D_pair → offered (the count of D_pair isn't wiped)
    const carry = await p.evaluate((i) => {
      const T = CoopGames.test, G = T.G; G.gd = null; T.start(i, 'duo');
      const L = G.L, k = L.spec.seq.indexOf('D_pair'), c = L.chunks[k], prev = L.chunks[k - 1];
      const put = (x) => { T.tp(0, x, 9.8); T.tp(1, x + 1.5, 9.8); for (let s = 0; s < 40; s++) T.stepFn(T.STEP); };
      const lose = (n) => { for (let h = 0; h < n; h++) { T.hurt(); for (let s = 0; s < 4; s++) T.stepFn(T.STEP); } };
      put(c.x0 + 4); lose(2);
      T.start(i, 'duo'); put(prev.x0 + 3); lose(1); const mid = !!T.guide.state().offer;
      put(c.x0 + 4); lose(1); const o = T.guide.state().offer;
      return { mid, offer: o ? L.chunks[o.ch].ch.id : null };
    }, I.M27);
    ok(!carry.mid && carry.offer === 'D_pair', `2 hearts lost in D_pair, a restart, 1 lost in D_lamps1 (no offer: ${!carry.mid}), 1 more in D_pair → offered for D_pair (${carry.offer})`);
    await p.evaluate(() => CoopGames.test.closeStage());
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('two')) {
    console.log('\n6c. Two phones (two pages on a local channel): either may answer, both players move; an old phone is told to reopen');
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.route(/open-meteo|supabase\.co/, r => r.abort());
    const phone = async (me, cx = ctx, chan = 'lpt-coop-levels-test') => {
      const p = await cx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.goto(APP_URL); await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
      await p.evaluate(() => App.demoMode());
      await p.evaluate(() => App.openCoop('home')); await p.waitForFunction(() => document.querySelector('.cg-home .cg-mode'), null, { timeout: T_OUT });
      await p.evaluate(() => CoopGames.close());
      await p.evaluate(([me, chan]) => {
        localStorage.setItem('cg_mode', 'online');
        const bc = new BroadcastChannel(chan), H = {}; window.__wire = []; window.__pay = [];
        bc.onmessage = (ev) => { const { e, m } = ev.data; window.__wire.push(m); if (H[e]) H[e](m); };
        window.__send = (e, m) => { window.__wire.push(m); bc.postMessage({ e, m }); return true; };
        window.__api = { me, names: { cs: 'A1', yy: 'B2' }, online: true, pet: null,
          live: { want() {}, send: (e, m) => window.__send(e, m), on: (e, f) => { H[e] = f; }, state: () => ({ joined: true }) },
          pay: async (...a) => { window.__pay.push(a.join('|')); return { pts: 0, why: 'test' }; }, coins() {}, payInfo: () => ({ paid: 0, max: 3, done: [] }), toast() {}, onClose() {},
          partnerPlay: async () => ({ lv: [], pl: {} }), saveProg() {}, photos: () => [], startDate: () => '2024-12-24', annivOpen: () => false, keep() {} };
      }, [me, chan]);
      return { p, errs };
    };
    const A = await phone('cs'), B = await phone('yy');
    await A.p.evaluate(() => CoopGames.open('home', window.__api));
    await A.p.waitForFunction(() => document.querySelector('.cg-home [data-r="peer"]'), null, { timeout: T_OUT });
    // the partner's phone still on the old version (NET_V 10) says hello
    await B.p.evaluate(() => { window.__old = setInterval(() => window.__send('cg', { t: 'hi', v: 10, who: 1 }), 300); });
    const told = await A.p.waitForFunction(() => /不是最新的/.test(document.querySelector('.cg-home [data-r="peer"]').textContent), null, { timeout: 6000 }).then(() => true, () => false);
    const hint = await A.p.evaluate(() => document.querySelector('.cg-home [data-r="peer"]').textContent);
    ok(told, `a phone on the old version (NET_V 10) → 「${hint.trim()}」`);
    await B.p.evaluate(() => { clearInterval(window.__old); return CoopGames.open('home', window.__api); });
    const peer = await A.p.waitForFunction(() => /也在这里/.test(document.querySelector('.cg-home [data-r="peer"]').textContent), null, { timeout: T_OUT }).then(() => true, () => false);
    const I = await ids(A.p);
    let both = false, offerA = false, offerB = false, moved = null, guided = null, wire = null;
    if (peer) {
      await A.p.evaluate(() => CoopGames.test.ui('free', 9));
      await A.p.click(`.cg-lv[data-i="${I.M27}"]`);
      both = await Promise.all([A, B].map(X => X.p.waitForFunction(() => CoopGames.test.G.state === 'play', null, { timeout: T_OUT }).then(() => true, () => false))).then(r => r.every(Boolean));
      const c = await A.p.evaluate(() => { const L = CoopGames.test.G.L, k = L.spec.seq.indexOf('D_pair'); return { x0: L.chunks[k].x0, nx0: L.chunks[k + 1].x0, nw: L.chunks[k + 1].ch.w }; });
      await A.p.evaluate((x) => CoopGames.test.tp(0, x, 9.8), c.x0 + 4);
      await B.p.evaluate((x) => CoopGames.test.tp(1, x, 9.8), c.x0 + 6);
      // both phones see both of them in D_pair, then the host's phone loses 3 hearts there
      await Promise.all([A, B].map(X => X.p.waitForFunction((x0) => CoopGames.test.G.players.every(q => q.x > x0 + 2 && q.x < x0 + 9 && q.grounded), c.x0, { timeout: T_OUT }).catch(() => {})));
      await A.p.evaluate(() => { const T = CoopGames.test; T.hurt(); T.hurt(); T.hurt(); });
      offerA = await guideOn(A.p, '我来带路'); offerB = await guideOn(B.p, '我来带路');
      if (offerB) await B.p.click('.cg-guide [data-g="yes"]');   // the guest answers; the host's phone applies it for both
      moved = await Promise.all([A, B].map(X => X.p.waitForFunction((c) => CoopGames.test.G.players.every(q => q.x + q.w / 2 >= c.nx0 && q.x + q.w / 2 < c.nx0 + c.nw), c, { timeout: T_OUT }).then(() => true, () => false)));
      guided = await Promise.all([A, B].map(X => X.p.evaluate(() => CoopGames.test.G.guided)));
      wire = await Promise.all([A, B].map(X => X.p.evaluate(() => {
        const ev = window.__wire.filter(m => m && m.t === 'ev' && m.k === 'gd');
        return { g: [...new Set(ev.map(m => m.g))].sort(), v: [...new Set(window.__wire.filter(m => m && m.t !== 'hi').map(m => m.v))],
          counters: window.__wire.some(m => m && typeof m === 'object' && /"(tr|fa|fl|pt|ft|g)":\s*\d/.test(JSON.stringify(Object.assign({}, m, { g: undefined })))) };
      })));
    }
    ok(peer && both && offerA && offerB, `the two phones start M27 together (${peer && both}); 3 hearts lost on the host's phone in D_pair → the offer shows on both (${offerA}, ${offerB})`);
    ok(moved && moved.every(Boolean) && guided.every(Boolean), `the guest's 好呀 → on both phones both players stand at the next piece (${JSON.stringify(moved)}), and both know it was with help`);
    const gs = wire ? [...new Set(wire.flatMap(w => w.g))].sort().join(',') : '';
    ok(wire && wire.every(w => w.v.length === 1 && w.v[0] === 11 && !w.counters) && gs === 'ask,go,offer', `on the wire: version 11 only, the 🐾 events offer → ask → go, and no counters in any message (${wire && JSON.stringify(wire.map(w => w.v))}, events ${gs})`);
    // review S1 on two phones: the guest's player goes on to D_clouds and is hit 3 times there while the host's waits behind →
    // the hit carries where it happened, so the host's phone offers help for D_clouds (not for the piece the host is on)
    let far = null;
    if (moved && moved.every(Boolean)) {
      await Promise.all([A, B].map(X => X.p.evaluate(() => { const g = CoopGames.test.G; g.gdOffer = null; g.hp = g.hpSeen = 5; })));   // (hearts back: 3 more must be there to lose)
      const d = await A.p.evaluate(() => { const L = CoopGames.test.G.L, k = L.spec.seq.indexOf('D_clouds'); return { k, x0: L.chunks[k].x0 }; });
      await B.p.evaluate((x) => CoopGames.test.tp(1, x, 9.8), d.x0 + 3);
      await A.p.waitForFunction((x0) => { const q = CoopGames.test.G.players[1]; return q.x > x0 + 1 && q.grounded; }, d.x0, { timeout: T_OUT }).catch(() => {});
      await B.p.evaluate(() => { const T = CoopGames.test; for (let h = 0; h < 3; h++) { T.G.players[1].inv = 0; T.hurt(); } });
      far = await A.p.waitForFunction(() => CoopGames.test.G.gdOffer, null, { timeout: T_OUT }).then(() => A.p.evaluate(() => { const G = CoopGames.test.G; return { ch: G.gdOffer.ch, host: G.L.chunkOf[Math.floor(G.players[0].x + G.players[0].w / 2)] }; }), () => null);
      far = far && Object.assign(far, { want: d.k });
    }
    ok(far && far.ch === far.want && far.host < far.want, `the guest is hit 3 times in D_clouds while the host's player waits behind → the host's phone offers help for D_clouds (${JSON.stringify(far)})`);
    ok(!A.errs.length && !B.errs.length, `no page errors ${A.errs.concat(B.errs).slice(0, 2).join(' | ')}`);
    await ctx.close();

    // review M1 (2026-12-24), two fresh phones: the guest's phone is a moment behind on the wire (its sends held) while its
    // player walks past the spot, so the host's phone still sees it behind and takes it there; on the guest's own screen
    // nobody is behind any more. Both phones must still know the clear was helped: at the house neither records a ★/最快
    // nor pays the first-clear point.
    const cx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await cx2.route(/open-meteo|supabase\.co/, r => r.abort());
    const H = await phone('cs', cx2, 'lpt-coop-levels-lag'), G2 = await phone('yy', cx2, 'lpt-coop-levels-lag');
    let lagv = null, step = 'open';
    try {
      for (const X of [H, G2]) await X.p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^cg_save|^cg_stat/.test(k)) localStorage.removeItem(k); localStorage.setItem(`cg_save3_${window.__api.me}`, JSON.stringify({ unlocked: 50, best: {} })); });
      await H.p.evaluate(() => CoopGames.open('home', window.__api)); await G2.p.evaluate(() => CoopGames.open('home', window.__api));
      await H.p.waitForFunction(() => /也在这里/.test((document.querySelector('.cg-home [data-r="peer"]') || {}).textContent || ''), null, { timeout: T_OUT });
      step = 'start M27';
      await H.p.evaluate(() => CoopGames.test.ui('free', 9));
      await H.p.click(`.cg-lv[data-i="${I.M27}"]`);
      await Promise.all([H, G2].map(X => X.p.waitForFunction(() => CoopGames.test.G.state === 'play', null, { timeout: T_OUT })));
      const c = await H.p.evaluate(() => { const L = CoopGames.test.G.L, k = L.spec.seq.indexOf('D_pair'); return { x0: L.chunks[k].x0, nx0: L.chunks[k + 1].x0, host: CoopGames.test.G.meIdx }; });
      // the host's player is already in D_clouds (past where the help goes), the guest's in D_pair; both phones see that
      step = 'both placed';
      await H.p.evaluate((x) => CoopGames.test.tp(0, x, 9.8), c.nx0 + 4);
      await G2.p.evaluate((x) => CoopGames.test.tp(1, x, 9.8), c.x0 + 6);
      await Promise.all([H, G2].map(X => X.p.waitForFunction((c) => { const [a, b] = CoopGames.test.G.players; return a.x > c.nx0 + 2 && b.x > c.x0 + 3 && b.x < c.nx0 - 2 && a.grounded && b.grounded; }, c, { timeout: T_OUT })));
      // the guest is hit 3 times in D_pair → the host's phone offers help for D_pair (on both phones)
      step = 'offer';
      await G2.p.evaluate(() => { const T = CoopGames.test; for (let h = 0; h < 3; h++) { T.G.players[1].inv = 0; T.hurt(); } });
      await H.p.waitForFunction(() => CoopGames.test.G.gdOffer, null, { timeout: T_OUT });
      await G2.p.waitForFunction(() => CoopGames.test.G.gdOffer, null, { timeout: T_OUT });
      const at = await H.p.evaluate(() => { const G = CoopGames.test.G; return { id: G.L.chunks[G.gdOffer.ch].ch.id, ...G.gdOffer.at }; });
      // the guest's sends are held back (a slow network) while its player walks past the spot
      step = 'guest past the spot';
      await G2.p.evaluate(() => { window.__held = []; window.__send0 = window.__send; window.__send = (e, m) => { window.__held.push([e, m]); return true; }; });
      await G2.p.evaluate((x) => CoopGames.test.tp(1, x, 9.8), at.x + 1.6);
      await G2.p.waitForFunction((x) => { const q = CoopGames.test.G.players[1]; return q.x + q.w / 2 > x + 0.5 && q.grounded; }, at.x, { timeout: T_OUT });
      const seen = await H.p.evaluate(() => { const q = CoopGames.test.G.players[1]; return q.x + q.w / 2; });
      // the host taps 好呀; the guest's phone hears 「go」 (its sends are still held) and shows what happened
      step = 'go on the guest';
      await H.p.evaluate(() => CoopGames.test.guide.yes());
      await G2.p.waitForFunction(() => { const g = document.querySelector('.cg-guide'); return !!g && !g.hidden && g.classList.contains('cg-gt'); }, null, { timeout: T_OUT });
      const after = await Promise.all([H, G2].map(X => X.p.evaluate(() => { const G = CoopGames.test.G, g = document.querySelector('.cg-guide'); return { guided: G.guided, cp: G.cp.x, toast: g.textContent }; })));
      // the network catches up, then both walk into the house
      step = 'catch up, house';
      await G2.p.evaluate(() => { window.__send = window.__send0; for (const [e, m] of window.__held) window.__send(e, m); window.__held = []; });
      await H.p.waitForFunction((x) => { const q = CoopGames.test.G.players[1]; return q.x + q.w / 2 > x + 0.5; }, at.x, { timeout: T_OUT });
      const door = await H.p.evaluate(() => CoopGames.test.G.L.door.x);
      await H.p.evaluate((d) => CoopGames.test.tp(0, d - 0.8, 9.82), door);
      await G2.p.evaluate((d) => CoopGames.test.tp(1, d - 0.2, 9.82), door);
      await Promise.all([H, G2].map(X => X.p.waitForFunction(() => CoopGames.test.G.state === 'result', null, { timeout: T_OUT })));
      const end = await Promise.all([H, G2].map(X => X.p.evaluate(() => { const st = document.querySelector('.cg-panel .stars'); return { guided: CoopGames.test.G.guided, best: (JSON.parse(localStorage.getItem(`cg_save3_${window.__api.me}`) || '{}').best || {}).M27 || null, pay: window.__pay.filter(x => /M27/.test(x)), stat: CoopGames.test.stats().M27 || {}, paw: !!st && /有人带路/.test(st.getAttribute('aria-label') || '') }; })));
      lagv = { host: c.host, offer: at.id, spot: at.x, seen: +seen.toFixed(2), after, end };
    } catch (e) { lagv = { step, error: String(e).slice(0, 160) }; }
    const L2 = lagv && lagv.end ? lagv : null;
    ok(L2 && L2.host === 0 && L2.offer === 'D_pair' && L2.seen < L2.spot && L2.after.every(a => a.guided && a.cp === L2.spot), `the guest's phone lags while its player walks past the spot; the host's 好呀 (it still saw the guest at ${L2 && L2.seen}, spot ${L2 && L2.spot}) → both phones know the try was helped and start again from the spot (${JSON.stringify(lagv && (lagv.after || lagv))})`);
    ok(L2 && L2.end.every(e => e.guided && !e.best && !e.pay.length && e.stat.g === 1 && e.stat.ft == null && e.paw), `…and at the house neither phone records a ★/最快 or pays the first-clear point; both show 🐾 (${JSON.stringify(L2 && L2.end.map(e => ({ best: e.best, pay: e.pay, g: e.stat.g, ft: e.stat.ft, paw: e.paw })))})`);
    ok(!H.errs.length && !G2.errs.length, `no page errors on the two lagging phones ${H.errs.concat(G2.errs).slice(0, 2).join(' | ')}`);
    await cx2.close();
  }

  if (want('old')) {
    console.log('\n7. An old save (v-118 shape) — a guard: what it shows may not change');
    const OLD = { save: { unlocked: 31, best: { M1: { t: 40.2, sm: [true, true, true], h: 3 }, M5: { t: 70.1, sm: [true, false, false], h: 1 }, M26: { t: 83.4, sm: [true, false, true], h: 4 } } }, paid: ['M1', 'M26', 'M5'], gc: { olddev01: { t: 240, d: '2026-12-20', n: 0 } } };
    const { p, ctx, errs } = await demoPage(browser, { arg: OLD, before: (o) => { localStorage.setItem('cg_save3_cs', JSON.stringify(o.save)); localStorage.setItem('cg_paid_coop_char1', JSON.stringify(o.paid)); localStorage.setItem('gc_cs', JSON.stringify(o.gc)); } });
    const coins0 = await p.evaluate(() => App._gcTest().mine);
    await openCoop(p); const I = await ids(p);
    const home = await p.evaluate(() => document.querySelector('.cg-home').textContent);
    await p.evaluate(() => CoopGames.test.ui('free', 9));
    const card = await p.evaluate((i) => document.querySelector(`.cg-lv[data-i="${i}"]`).textContent, I.M26);
    const open = await p.evaluate(async () => { const out = []; for (let k = 0; k < 10; k++) { CoopGames.test.ui('free', k); for (const b of document.querySelectorAll('.cg-lv[data-i]')) if (!b.disabled) out.push(+b.dataset.i); } return { open: out.sort((a, b) => a - b), unlocked: CoopGames.test.G.save.unlocked }; });
    const wantOpen = [...Array(31).keys(), I.M26, I.M27].sort((a, b) => a - b);
    ok(/⭐ 6\/149/.test(home) && /★☆★/.test(card) && /最快 1:23/.test(card) && open.unlocked === 31 && JSON.stringify(open.open) === JSON.stringify(wantOpen) && coins0 === 240,
      `still ⭐ 6/149, M26 ★☆★ · 最快 1:23, 31 levels open (plus M26 with its record and M27 after it), 🪙 240 earned (${coins0})`);
    await p.evaluate((i) => CoopGames.test.start(i, 'duo'), I.M26);
    await finish(p, { time: 200 });
    await p.waitForFunction(() => /以前通关过了/.test((document.querySelector('.cg-panel [data-r="pay"]') || {}).textContent || ''), null, { timeout: T_OUT }).catch(() => {});
    const again = await p.evaluate(() => ({ pay: document.querySelector('.cg-panel [data-r="pay"]').textContent, best: CoopGames.test.G.save.best.M26 }));
    ok(/以前通关过了/.test(again.pay) && !(await ledger(p)).length && again.best.t === 83.4 && JSON.stringify(again.best.sm) === '[true,false,true]', `M26 cleared again pays no second time (「${again.pay}」) and keeps ★☆★, 1:23`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('counters')) {
    console.log('\n8. The counters: on this phone, in no save, and the 「📊 闯关记录」 list');
    const { p, ctx, errs, reqs } = await demoPage(browser, { before: allOpen });
    await openCoop(p); const I = await ids(p);
    await p.evaluate(() => CoopGames.test.ui('free', 9));
    await p.click(`.cg-lv[data-i="${I.M27}"]`);
    await p.waitForFunction(() => document.querySelector('.cg-panel [data-a="go"]'), null, { timeout: T_OUT });
    await p.click('.cg-panel [data-a="go"]');
    await p.waitForFunction(() => CoopGames.test.G.state === 'play' && CoopGames.test.G.time > 1, null, { timeout: T_OUT });
    await p.evaluate(() => { CoopGames.test.hurt(); CoopGames.test.hurt(); });
    const f2 = await p.waitForFunction(() => ((CoopGames.test.stats ? CoopGames.test.stats() : {}).M27 || {}).fa === 2, null, { timeout: T_OUT }).then(() => true, () => false);
    await p.evaluate(() => { const T = CoopGames.test; if (T.guide) T.guide.no(); T.hurt(); T.hurt(); T.hurt(); });
    await p.waitForFunction(() => document.querySelector('.cg-panel [data-a="re"]') && CoopGames.test.G.state === 'fail', null, { timeout: T_OUT });
    await p.click('.cg-panel [data-a="re"]');
    await p.waitForFunction(() => ((CoopGames.test.stats ? CoopGames.test.stats() : {}).M27 || {}).tr === 2, null, { timeout: T_OUT }).catch(() => {});
    const st = await p.evaluate(() => ({ s: (CoopGames.test.stats ? CoopGames.test.stats() : {}).M27, key: CoopGames.test.statKey ? CoopGames.test.statKey() : '(none)', keys: Object.keys(localStorage).filter(k => /^cg_/.test(k)) }));
    const counted = f2 && st.s && st.s.tr === 2 && st.s.fa === 5 && st.s.fl === 1 && st.s.pt > 0;
    await p.evaluate(() => CoopGames.test.closeStage());
    const save = await p.evaluate(() => JSON.parse(localStorage.getItem('cg_save3_cs')));
    const known = ['unlocked', 'best', 'seen', 'day', 'endless', 'road2'];
    const extra = Object.keys(save).filter(k => !known.includes(k)).concat(Object.values(save.best || {}).flatMap(r => Object.keys(r).filter(k => !['t', 'sm', 'h'].includes(k))));
    const appSrc = await p.evaluate(async () => (await fetch('app.js')).text());
    const sent = reqs.filter(r => /cg_stat|"tr":|"fa":|"fl":/.test(r.body));
    ok(counted && !extra.length && !/cg_stat/.test(appSrc) && !sent.length, `M27 counted on this phone — 2 tries, 5 hearts lost, out of hearts once, ${st.s && st.s.pt}s played, as ${st.key} — with no new fields in the synced save (${Object.keys(save).join(', ')}); the progress sync never reads cg_stat_*, and no request carries them (${reqs.length} requests seen)`);
    await p.evaluate(() => CoopGames.test.ui('free'));
    if (await p.$('.cg-home [data-a="stats"]')) await p.click('.cg-home [data-a="stats"]');
    const row = await p.evaluate(() => { const r = document.querySelector('.cg-srow[data-id="M27"]'); return r ? r.textContent : ''; });
    ok(/试了 2 次/.test(row) && /掉了 5 颗心/.test(row) && /心用完 1 次/.test(row) && /只存在这部手机上/.test(await p.evaluate(() => document.querySelector('.cg-home').textContent)), `「📊 闯关记录」 lists it: 「${row}」`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
