// Quality pass, 2026-12-24 (the live-app issues the designer's mocks found): button fonts that browsers dropped, text
// contrast, tap sizes, the story map's circles, and no page errors at 360 / 390 / 820. Demo mode, no backend, no accounts.
//   python3 -m http.server PORT   then   APP_URL=http://localhost:PORT/index.html node tools/polish-test.js
//   ONLY=fonts,contrast,taps,map,errors runs some sections
// Contrast is measured the way the designer did: the text is hidden, the screen is shot, and the background behind each
// glyph line box is sampled (the darkest 5 % for dark text, the brightest 5 % for light text), then the text colour with its
// opacity is laid over it. Floor: 4.5:1 for text, 3:1 for large text (24 px, or 18.66 px bold).
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (k) => !ONLY.length || ONLY.includes(k);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✅', m); } else { fail++; console.log('  ❌', m); } };
const T_OUT = 20000;
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// every story level cleared (so the map shows its ✓ badges), every level open
const SAVE = (ids) => JSON.stringify({ unlocked: 50, best: Object.fromEntries(ids.map(id => [id, { t: 60, sm: [true, true, true], h: 0 }])) });
async function demo(browser, { w = 390, h = 844, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 700, hasTouch: w < 700, colorScheme: scheme });
  await ctx.addInitScript((m) => { try { localStorage.setItem('theme_mode', m); } catch (e) {} }, scheme);
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await ctx.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => App.demoMode());
  await p.evaluate(async () => { await App.quickEntry('c1'); for (const k of Object.keys(localStorage)) if (/^cg_|^cgb_|^gc_/.test(k)) localStorage.removeItem(k); });
  await p.evaluate(() => App.demoMode());
  await p.evaluate(() => { document.getElementById('start-page')?.remove(); document.getElementById('anv-root')?.remove(); document.querySelector('.bdf-root')?.remove(); });   // (the splash and the day's greetings, over 首页)
  return { p, ctx, errs };
}
const openCoop = async (p) => {
  await p.evaluate(() => App.openCoop('home'));
  await p.waitForFunction(() => document.querySelector('.cg-home .cg-mode'), null, { timeout: T_OUT });
  const ids = await p.evaluate(() => CoopGames.test.STORY_LV.map(L => L.id));
  await p.evaluate((s) => { localStorage.setItem('cg_save3_cs', s); CoopGames.close(); }, SAVE(ids));
  await p.evaluate(() => App.openCoop('home'));
  await p.waitForFunction(() => document.querySelector('.cg-home .cg-mode'), null, { timeout: T_OUT });
};
// contrast of the text in every element matching sel (its own text and its children's), as shown now
// the screen settled: every animation that ends has ended (a card fading in would read as faint text)
const settled = (p) => p.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().iterations === Infinity), null, { timeout: T_OUT, polling: 100 }).catch(() => {});
// 首页 with something done today, so the ✓ chips show (签到 on this demo phone: local only)
const checkIn = async (p) => { await p.evaluate(() => App.doCheckin()); await p.waitForFunction(() => document.querySelector('.td-chip'), null, { timeout: T_OUT }).catch(() => {}); };
async function contrast(p, sel) {
  await p.evaluate((sel) => { const e = document.querySelector(sel); if (e) e.scrollIntoView({ block: 'center' }); }, sel);
  await settled(p);
  const boxes = await p.evaluate((sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || cs.visibility === 'hidden' || r.bottom < 0 || r.top > innerHeight) continue;
      const rg = document.createRange(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.nodeValue.replace(/[\s\p{Extended_Pictographic}️]/gu, '').length) continue;
        rg.selectNodeContents(n); for (const q of rg.getClientRects()) { x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom); }
      }
      if (x1 < x0) continue;
      let op = 1; for (let a = el; a; a = a.parentElement) op *= parseFloat(getComputedStyle(a).opacity);
      const fs = parseFloat(cs.fontSize);
      out.push({ x: x0, y: y0 + (y1 - y0) * .15, w: x1 - x0, h: (y1 - y0) * .7, color: cs.color, op, large: fs >= 24 || (fs >= 18.66 && parseInt(cs.fontWeight) >= 700), t: (el.className || el.tagName) + ' 「' + el.textContent.trim().slice(0, 12) + '」' });
    }
    return out;
  }, sel);
  if (!boxes.length) return { min: 0, n: 0, worst: `nothing matches ${sel}` };
  await p.evaluate(() => { const s = document.createElement('style'); s.id = '__hide'; s.textContent = '*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}'; document.head.appendChild(s); });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = await p.screenshot();
  await p.evaluate(() => document.getElementById('__hide').remove());
  const dpr = await p.evaluate(() => devicePixelRatio);
  const px = await p.evaluate(async ({ b64, boxes, dpr }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return boxes.map(bx => { const x = Math.max(0, Math.round(bx.x * dpr)), y = Math.max(0, Math.round(bx.y * dpr)), ww = Math.max(1, Math.round(bx.w * dpr)), hh = Math.max(1, Math.round(bx.h * dpr));
      const d = g.getImageData(x, y, Math.max(1, Math.min(ww, c.width - x)), Math.max(1, Math.min(hh, c.height - y))).data, o = [];
      for (let i = 0; i < d.length; i += 4 * 5) o.push([d[i], d[i + 1], d[i + 2]]); return o; });
  }, { b64: png.toString('base64'), boxes, dpr });
  let min = 99, worst = '';
  boxes.forEach((b, i) => {
    const s = px[i]; if (!s || !s.length) return;
    const m = b.color.match(/[\d.]+/g).map(Number), a = (m[3] == null ? 1 : m[3]) * b.op;
    const sorted = s.map(c => [lum(c), c]).sort((x, y) => x[0] - y[0]);
    const tl = lum(m.slice(0, 3)), med = sorted[Math.floor(sorted.length / 2)][0];
    const wbg = tl < med ? sorted[Math.floor(sorted.length * 0.05)][1] : sorted[Math.floor(sorted.length * 0.95)][1];   // darkest bg for dark text, brightest for light text
    const eff = m.slice(0, 3).map((v, k) => v * a + wbg[k] * (1 - a));
    const r = ratio(eff, wbg) / (b.large ? 3 / 4.5 : 1);   // large text: scaled so 4.5 is the floor for both
    if (r < min) { min = r; worst = `${b.t} ${ratio(eff, wbg).toFixed(2)}:1${b.large ? ' (large)' : ''}`; }
  });
  return { min, n: boxes.length, worst };
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });

  if (want('fonts')) {
    console.log('\n1. Button fonts: `font: 800 16px/1 inherit` is not valid CSS, so browsers dropped the size and weight');
    const bad = [];
    for (const f of ['app.js', 'home.js', 'coop.js', 'ui3d.css', 'index.html']) {
      fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n').forEach((l, n) => { if (/font:\s*\d{3}\s+[\d.]+px(\/[\d.]+)?\s+inherit\s*[;}]/.test(l)) bad.push(`${f}:${n + 1}`); });
    }
    ok(!bad.length, `no font shorthand ending in a bare \`inherit\` left (${bad.join(', ') || 'none'})`);
    const { p, ctx, errs } = await demo(browser);
    // ui3d.css (the default look): the 8 rules now carry their size and weight
    const rules = await p.evaluate(() => {
      const want = ['.u3d-settle-chip', '.u3d-seg button', '.u3d-cat', '.u3d-cat.on::after', '.u3d-seg button i', '.u3d-go', '.u3d-more'], got = {};
      for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch (e) { continue; } if (!/ui3d\.css/.test(sh.href || '')) continue;
        for (const r of rs) if (r.selectorText) for (const w of want) if (r.selectorText.replace(/html\.ui3d\s+/g, '') === w && r.style.fontSize) got[w] = `${r.style.fontWeight} ${r.style.fontSize}/${r.style.lineHeight}`; }
      return { want, got };
    });
    ok(rules.want.every(w => rules.got[w]), `ui3d.css: every one of those rules sets its size and weight (${rules.want.map(w => `${w} ${rules.got[w] || '—'}`).join(' · ')})`);
    // the real 接零食「开始」 button: 16 px / 800 (it was 13.3 px / 400)
    await p.evaluate(() => App.openGames());
    await p.waitForFunction(() => document.querySelector('.mg-root .mg-pick'), null, { timeout: T_OUT });
    await p.evaluate(() => { const b = [...document.querySelectorAll('.mg-root .mg-pick')].find(x => /接零食/.test(x.textContent)); b && b.click(); });
    const btn = await p.waitForFunction(() => document.querySelector('.mg-btn.mg-start'), null, { timeout: T_OUT }).then(() => p.evaluate(() => { const c = getComputedStyle(document.querySelector('.mg-btn.mg-start')); return `${c.fontWeight} ${c.fontSize} ${c.fontFamily.slice(0, 20)}`; }), () => '');
    const body = await p.evaluate(() => getComputedStyle(document.body).fontFamily.slice(0, 20));
    ok(/^800 16px/.test(btn) && btn.endsWith(body), `接零食's 「开始」 is 800 16px in the app's own font (${btn}; page font ${body})`);
    // review N-d: the ＋ sheet's count badge and the keys in 我们的家's help were 11.5 px; the floor is 12
    await p.evaluate(() => App.openHome());
    await p.waitForFunction(() => document.getElementById('hm-style'), null, { timeout: T_OUT }).catch(() => {});
    const tiny = await p.evaluate(() => {
      const want = ['.u3d-seg button i', '.hm-help kbd'], got = {};
      for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch (e) { continue; }
        for (const r of rs) if (r.selectorText && r.style.fontSize) { const sel = r.selectorText.replace(/html\.ui3d\s+/g, ''); if (want.includes(sel)) got[sel] = parseFloat(r.style.fontSize); } }
      return { want, got };
    });
    ok(tiny.want.every(w => tiny.got[w] >= 12), `the ＋ sheet's count badge and 我们的家's help keys are ≥ 12 px (${tiny.want.map(w => `${w} ${tiny.got[w] || '—'} px`).join(' · ')})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('contrast')) {
    for (const scheme of ['light', 'dark']) {
      console.log(`\n2. Contrast (${scheme})`);
      const { p, ctx, errs } = await demo(browser, { scheme });
      await checkIn(p);
      const c1 = await contrast(p, '.td-chip');
      ok(c1.n && c1.min >= 4.5, `首页: the ✓ chips (${c1.n}) ≥ 4.5:1 (lowest ${c1.min.toFixed(2)}: ${c1.worst})`);
      await p.evaluate(() => App.openGames());
      await p.waitForFunction(() => document.querySelector('.mg-root .mg-pick'), null, { timeout: T_OUT });
      const c2 = await contrast(p, '.mg-pick span:not(.mg-ic), .mg-how');
      ok(c2.n && c2.min >= 4.5, `小游戏: the game cards' lines (${c2.n}) ≥ 4.5:1 (lowest ${c2.min.toFixed(2)}: ${c2.worst})`);
      await p.evaluate(() => document.querySelector('.mg-root')?.remove());
      await openCoop(p);
      const c3 = await contrast(p, '.cg-mode small');
      ok(c3.n && c3.min >= 4.5, `一起回家: the start cards' small lines (${c3.n}) ≥ 4.5:1 (lowest ${c3.min.toFixed(2)}: ${c3.worst})`);
      await p.evaluate(() => CoopGames.test.ui('free', 0));
      const c4 = await contrast(p, '.cg-lv .st, .cg-lv .bt, .cg-lv .co');
      ok(c4.n && c4.min >= 4.5, `自由选关: the level cards' ★, best time and coin lines (${c4.n}) ≥ 4.5:1 (lowest ${c4.min.toFixed(2)}: ${c4.worst})`);
      await p.evaluate(() => CoopGames.test.ui('story'));
      const c5 = await contrast(p, '.cg-node i');
      ok(c5.n >= 6 && c5.min >= 4.5, `the story map's ✓ badges (${c5.n}) ≥ 4.5:1 (lowest ${c5.min.toFixed(2)}: ${c5.worst})`);
      await p.evaluate(() => CoopGames.test.playScene('c0'));
      await p.waitForFunction(() => document.querySelector('.cg-sc-b button'), null, { timeout: T_OUT });
      const c6 = await contrast(p, '.cg-sc-b button');
      ok(c6.n && c6.min >= 4.5, `the comic's buttons (「继续」…, ${c6.n}) ≥ 4.5:1 (lowest ${c6.min.toFixed(2)}: ${c6.worst})`);
      ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }

  if (want('taps')) {
    console.log('\n3. Tap sizes and the smallest text');
    const { p, ctx, errs } = await demo(browser, { w: 360, h: 740 });
    await checkIn(p);   // (so there is a ✓ chip as well as a 去玩)
    await p.evaluate(() => document.querySelector('#today-card').scrollIntoView({ block: 'center' }));
    await settled(p);
    const td = await p.evaluate(() => [...document.querySelectorAll('.td-go, .td-chip')].map(b => { const r = b.getBoundingClientRect();
      // the height a finger can hit, by hit-testing down the middle
      let hh = 0; const cx = r.left + r.width / 2; for (let y = Math.floor(r.top) - 12; y <= r.bottom + 12; y++) { const e = document.elementFromPoint(cx, y + .5); if (e && (e === b || b.contains(e))) hh++; }
      return `${b.className.replace(/\s+/g, '.')} 「${b.textContent.trim().slice(0, 6)}」 ${Math.round(r.height)}/${hh}`; }));
    const short = td.filter(t => +t.split('/').pop() < 44);
    ok(td.length && !short.length, `首页: every 去答 / 去玩 button and ✓ chip can be hit over ≥ 44 px (drawn/hit: ${td.join(' · ')})`);
    await openCoop(p);
    const seg = await p.evaluate(() => [...document.querySelectorAll('.cg-seg button')].map(b => Math.round(b.getBoundingClientRect().height * 10) / 10));
    ok(seg.length && seg.every(h => h >= 44), `一起回家: the mode buttons (一起玩 / 一个人玩 …) are ≥ 44 px tall (${seg.join(', ')})`);
    await p.evaluate(() => CoopGames.test.ui('free', 0));
    const small = await p.evaluate(() => [...document.querySelectorAll('.cg-lv .bt, .cg-lv .co, .cg-lv .df')].map(e => parseFloat(getComputedStyle(e).fontSize)));
    ok(small.length && Math.min(...small) >= 12, `自由选关: the level cards' small lines are ≥ 12 px (smallest ${Math.min(...small)} px of ${small.length})`);
    ok(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  if (want('map')) {
    console.log('\n4. The story map: no circle over another, every ✓ badge in sight');
    for (const w of [360, 390, 820]) {
      const { p, ctx, errs } = await demo(browser, { w, h: w > 700 ? 1180 : 800 });
      await openCoop(p);
      await p.evaluate(() => CoopGames.test.ui('story'));
      const m = await p.evaluate(() => {
        const ns = [...document.querySelectorAll('.cg-smap .cg-node')].map(n => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, d: r.width }; });
        let gap = 1e9; for (let a = 0; a < ns.length; a++) for (let b = a + 1; b < ns.length; b++) gap = Math.min(gap, Math.hypot(ns[a].x - ns[b].x, ns[a].y - ns[b].y) - (ns[a].d + ns[b].d) / 2);
        const map = document.querySelector('.cg-smap').getBoundingClientRect();
        const badges = [...document.querySelectorAll('.cg-node i')].map(i => { const r = i.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === i; });
        const inside = [...document.querySelectorAll('.cg-smap .cg-node, .cg-smap .cg-smap-lab')].every(n => { const r = n.getBoundingClientRect(); return r.left >= map.left - 0.5 && r.right <= map.right + 0.5 && r.top >= map.top - 0.5 && r.bottom <= map.bottom + 0.5; });
        const lab = document.querySelector('.cg-smap-lab').getBoundingClientRect();
        const labClear = ns.every(n => n.y - n.d / 2 >= lab.bottom || n.x + n.d / 2 <= lab.left || n.x - n.d / 2 >= lab.right || n.y + n.d / 2 <= lab.top);
        return { n: ns.length, gap: Math.round(gap * 10) / 10, badges: badges.length, seen: badges.filter(Boolean).length, inside, labClear, sw: document.documentElement.scrollWidth, vw: innerWidth };
      });
      ok(m.n === 10 && m.gap >= 0 && m.badges >= 6 && m.seen === m.badges && m.inside && m.labClear && m.sw <= m.vw, `at ${w}: 10 circles, none over another (closest edge gap ${m.gap} px), ✓ badges seen ${m.seen}/${m.badges}, all inside the map and clear of its label (${m.inside}, ${m.labClear})`);
      ok(!errs.length, `no page errors at ${w} ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }

  if (want('errors')) {
    console.log('\n5. The screens this pass touched, at 360 / 390 / 820: no page errors, nothing wider than the screen');
    for (const w of [360, 390, 820]) {
      const { p, ctx, errs } = await demo(browser, { w, h: w > 700 ? 1180 : 800 });
      const wide = [];
      const chk = async (name) => { const sw = await p.evaluate(() => document.documentElement.scrollWidth); if (sw > w) wide.push(`${name} ${sw}`); };
      await chk('首页');
      await p.evaluate(() => App.openGames()); await p.waitForFunction(() => document.querySelector('.mg-root .mg-pick'), null, { timeout: T_OUT }); await chk('小游戏');
      await p.evaluate(() => { const b = [...document.querySelectorAll('.mg-root .mg-pick')].find(x => /接零食/.test(x.textContent)); b && b.click(); });
      await p.waitForFunction(() => document.querySelector('.mg-btn.mg-start'), null, { timeout: T_OUT }).catch(() => {}); await chk('接零食');
      await p.evaluate(() => document.querySelector('.mg-root')?.remove());
      await openCoop(p); await chk('一起回家');
      await p.evaluate(() => CoopGames.test.ui('free', 0)); await chk('自由选关');
      await p.evaluate(() => CoopGames.test.ui('story')); await chk('故事');
      await p.evaluate(() => CoopGames.test.playScene('c0')); await chk('漫画');
      ok(!errs.length && !wide.length, `at ${w}: 0 page errors (${errs.length}), no screen wider than ${w} (${wide.join(', ') || 'none'})`);
      await ctx.close();
    }
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
