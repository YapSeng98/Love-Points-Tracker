// Part 2 screen fixes (2026-12-06), on demo data and a fixed clock:
//   我们的时光 — ‹ 返回 at the top; years + the months after them (not total months); no start date → a way to set it;
//                a tap on a photo opens it big (‹ › / keys / swipe, Esc), deleting only from there;
//   小窝 on its side — the room is there (it was 0 px tall), beside the panel.
// Serve the repo on :8765 first (or APP_URL=…).  node tools/part2-test.js
const path = require('path');
const { chromium } = require(process.env.PW || path.join(process.env.HOME, '.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core'));
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let pass = 0, fail = 0;
const T = (ok, name, extra = '') => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || !extra ? '' : '  — ' + extra)); };

const pic = c => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${c}"/></svg>`);
function seed(o = {}) {
  return {
    mode: 'reward', rewardTarget: 100, punishThreshold: -80, entries: {}, history: [], archive: [],
    letters: [], goalName: '', goalIcon: '🎯', goalTarget: 0,
    petName: '呆呆', petSpecies: 'dog', petExp: 600, petBase: 0, petEquipped: '',
    wx1: '', wx2: '', charName1: 'CS', charName2: 'YY', charImg1: '', charImg2: '',
    startDate: '2024-12-24', categories: [], rewards: [], punishments: [], decorOwned: [],
    photos: [
      { id: 'p1', image: pic('#E88'), caption: '测试照片一', date: '2025-01-02', char: 'char1' },
      { id: 'p2', image: pic('#8AE'), caption: '测试照片二', date: '2025-06-01', char: 'char2' },
      { id: 'p3', image: pic('#8C8'), caption: '', date: '2026-02-14', char: 'char1' },
    ],
    ...o,
  };
}

async function open(browser, w, h, data) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Singapore' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.clock.setFixedTime(new Date('2026-12-06T13:00:00+08:00'));
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.addInitScript(d => { if (sessionStorage.getItem('s')) return; localStorage.clear();
    localStorage.setItem('love_score_data', JSON.stringify(d)); sessionStorage.setItem('s', '1'); }, data);
  await p.goto(APP_URL);
  await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => document.getElementById('start-page')?.remove());
  await p.evaluate(() => App.demoMode());
  await p.waitForTimeout(900);
  return { p, ctx, errs };
}
const txt = (p, id) => p.evaluate(i => document.getElementById(i)?.textContent.trim(), id);

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });

  console.log('我们的时光');
  {
    const { p, ctx, errs } = await open(browser, 390, 844, seed());
    await p.evaluate(() => App.showLovePage()); await p.waitForTimeout(700);
    // 2024-12-24 → 2026-12-06: 1 year and 11 months, 713 days, 101 weeks in all
    T(await txt(p, 'lp-years') === '1' && await txt(p, 'lp-months') === '11', 'years + the months after them (1 年 11 个月)',
      (await txt(p, 'lp-years')) + ' / ' + (await txt(p, 'lp-months')));
    T(await txt(p, 'lp-weeks') === '101', 'weeks are the total (101)', await txt(p, 'lp-weeks'));
    const back = await p.$('#love-page .lp-back');
    const bb = back && await back.boundingBox();
    T(!!bb && bb.y < 80 && bb.x < 60 && bb.height >= 30, '‹ 返回 top-left, big enough to tap', JSON.stringify(bb));
    T(await p.$$eval('.lp-mem-del', e => e.length) === 0, 'no ✕ on the thumbnails');
    await p.click('.lp-mem-thumb >> nth=1'); await p.waitForTimeout(300);
    T(await p.evaluate(() => document.querySelector('.lpv-n')?.textContent) === '2 / 3', 'a tap opens that photo big (2 / 3)');
    T(await p.evaluate(() => document.querySelector('.lpv-cap')?.textContent.includes('测试照片二') && document.querySelector('.lpv-cap').textContent.includes('2025-06-01')), 'with its caption and date');
    const top = await p.evaluate(() => { const r = document.querySelector('.lpv-img').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.className; });
    T(top === 'lpv-img', 'the photo is on top of 我们的时光', top);
    await p.keyboard.press('ArrowRight');
    T(await p.evaluate(() => document.querySelector('.lpv-n').textContent) === '3 / 3', '→ next');
    await p.click('.lpv-next');
    T(await p.evaluate(() => document.querySelector('.lpv-n').textContent) === '1 / 3', '› wraps round to the first');
    // a swipe left goes forward, and its click does not close the viewer
    const c = await p.evaluate(() => { const r = document.querySelector('.lpv-img').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await p.mouse.move(c.x + 80, c.y); await p.mouse.down(); await p.mouse.move(c.x - 80, c.y, { steps: 4 }); await p.mouse.up();
    T(await p.evaluate(() => document.querySelector('.lpv-n')?.textContent) === '2 / 3', 'a swipe moves on, and stays open');
    await p.keyboard.press('Escape');
    T(await p.evaluate(() => !document.querySelector('.lpv-root') && document.getElementById('love-page').classList.contains('open')),
      'Esc closes the photo, not 我们的时光');
    await p.click('.lp-mem-thumb >> nth=0'); await p.waitForTimeout(200);
    await p.click('.lpv-btn[data-a="del"]'); await p.waitForTimeout(300);
    T(await p.evaluate(() => !document.querySelector('.lpv-root')) && /删除/.test(await p.evaluate(() => document.body.innerText)),
      '🗑 asks before deleting');
    await p.keyboard.press('Escape').catch(() => {});
    await p.evaluate(() => document.querySelectorAll('.modal-overlay.open, .confirm-overlay').forEach(m => m.classList.remove('open')));
    await p.click('#love-page .lp-back'); await p.waitForTimeout(450);
    T(await p.evaluate(() => !document.getElementById('love-page').classList.contains('open')), '‹ 返回 closes 我们的时光');
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
  }

  console.log('我们的时光 with no start date');
  {
    const { p, ctx, errs } = await open(browser, 390, 844, seed({ startDate: '' }));
    await p.evaluate(() => App.showLovePage()); await p.waitForTimeout(700);
    T(await p.evaluate(() => document.querySelector('.love-days-label')?.textContent) === '从哪天开始的？', 'asks when it started');
    T(await p.evaluate(() => document.querySelector('.lp-stats')?.hidden === true), 'no row of -- -- --');
    await p.click('.love-since-card'); await p.waitForTimeout(700);
    T(await p.evaluate(() => document.activeElement?.id === 'cfg-start-date' && !document.getElementById('love-page').classList.contains('open')),
      'a tap opens 设置 on the date', await p.evaluate(() => document.activeElement?.id));
    T(!errs.length, 'no page errors', errs.join(' | '));
    await ctx.close();
  }

  console.log('小窝 on its side');
  for (const [w, h] of [[844, 390], [667, 375], [390, 844]]) {
    const { p, ctx, errs } = await open(browser, w, h, seed());
    await p.evaluate(() => App.showPetHome()); await p.waitForTimeout(1200);
    const g = await p.evaluate(() => {
      const r = document.querySelector('.pet-room').getBoundingClientRect(), s = document.querySelector('.pet-stage').getBoundingClientRect();
      const pn = document.querySelector('.pet-panel').getBoundingClientRect();
      return { rh: r.height, rw: r.width, rb: r.bottom, sh: s.height, sTop: s.top - r.top, pnL: pn.left, rR: r.right, vh: innerHeight, vw: innerWidth };
    });
    const side = w > h;
    T(g.rh >= (side ? 250 : 300) && g.rb <= g.vh, `${w}×${h}: the room is there (${Math.round(g.rh)} px tall, on screen)`, JSON.stringify(g));
    T(g.sh > 0 && g.sh < g.rh * 0.6 && g.sTop >= 0, `${w}×${h}: the pet fits in it`, JSON.stringify(g));
    if (side) T(g.pnL >= g.rR - 1, `${w}×${h}: the panel is beside it`, JSON.stringify(g));
    T(!errs.length, `${w}×${h}: no page errors`, errs.join(' | '));
    await ctx.close();
  }

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
