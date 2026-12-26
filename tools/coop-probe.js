// Step 1 of the level work (spec .claude/team/review/spec-levels.md §1 and acceptance 1): for every one of the 50 levels,
// the play-test bot's time with no hits and the hearts it loses with real hits, on one phone — two people (duo) and one
// person playing both (solo). Everything is run twice, each time in a fresh page, and the two runs must agree. The bot
// never dodges and only proves a level can be done, so read the numbers as a comparison between levels, not as how long
// the couple takes. Nothing is stored or sent.
//   python3 -m http.server PORT   then   APP_URL=http://localhost:PORT/index.html node tools/coop-probe.js
//   LEVELS=M26,M29 for a few · OUT=.claude/team/qa/levels-probe-YYYY-MM-DD.txt also writes the table there
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/Users/ycs/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const fs = require('fs'), path = require('path');
const APP_URL = process.env.APP_URL || 'http://localhost:8765/index.html';
const BOT = fs.readFileSync(path.join(__dirname, 'coop-bot.js'), 'utf8');
const ONLY = (process.env.LEVELS || '').split(',').filter(Boolean);

async function run(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.route(/open-meteo|supabase\.co/, r => r.abort());
  await p.goto(APP_URL); await p.waitForFunction(() => typeof App !== 'undefined' && App.demoMode);
  await p.evaluate(() => App.demoMode());
  await p.evaluate(() => App.openCoop('home')); await p.waitForFunction(() => document.querySelector('.cg-home .cg-mode'), null, { timeout: 20000 });
  await p.addScriptTag({ content: BOT });
  const levels = await p.evaluate(() => CoopGames.test.LEVELS.map((L, i) => ({ i, id: L.id, name: L.name, world: L.world, diff: L.diff || 0 })));
  const rows = [];
  for (const L of levels) {
    if (ONLY.length && !ONLY.includes(L.id)) continue;
    const row = Object.assign({}, L);
    for (const mode of ['duo', 'solo']) {
      const a = await p.evaluate(([i, m]) => window.__bot.play(i, true, m), [L.i, mode]);    // no hits: the time
      const b = await p.evaluate(([i, m]) => window.__bot.play(i, false, m), [L.i, mode]);   // real hits: hearts lost
      row[mode] = { t: a.ok ? a.time : null, at: a.ok ? '' : `${a.chunk}(${a.why})`, lost: b.ok ? 5 - b.hp : null, out: b.ok ? '' : `${b.chunk}(${b.why})` };
    }
    rows.push(row);
  }
  await p.evaluate(() => CoopGames.test.closeStage());
  await ctx.close();
  return { rows, errs };
}
const cell = (m) => `${m.t == null ? `stuck ${m.at}` : m.t.toFixed(1) + 's'} / ${m.lost == null ? `out at ${m.out}` : m.lost + '♥'}`;

(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const r1 = await run(browser), r2 = await run(browser);
  await browser.close();
  const key = (r) => JSON.stringify(r.rows.map(x => [x.id, x.duo, x.solo]));
  const same = key(r1) === key(r2);
  const lines = [`一起回家 · the bot on each level (${new Date().toISOString().slice(0, 10)}, ${APP_URL})`,
    'time with no hits / hearts lost with real hits (of 5), on one phone: two people | one person playing both', ''];
  for (const x of r1.rows) lines.push(`${x.id.padEnd(4)} ${x.name.padEnd(8, '　')} w${x.world + 1} ${'●'.repeat(x.diff).padEnd(3, '○')}  ${cell(x.duo).padEnd(26)} | ${cell(x.solo)}`);
  const stuck = r1.rows.filter(x => x.duo.t == null || x.solo.t == null).map(x => x.id);
  lines.push('', `levels: ${r1.rows.length} · stuck with no hits: ${stuck.length ? stuck.join(', ') : 'none'} · the two runs ${same ? 'give the same numbers' : 'DIFFER'} · page errors ${r1.errs.length + r2.errs.length}`);
  const text = lines.join('\n');
  console.log(text);
  if (process.env.OUT) { fs.mkdirSync(path.dirname(process.env.OUT), { recursive: true }); fs.writeFileSync(process.env.OUT, text + '\n'); console.log(`\nwritten to ${process.env.OUT}`); }
  process.exit(same && !stuck.length && !r1.errs.length && !r2.errs.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
