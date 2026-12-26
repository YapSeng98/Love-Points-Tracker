#!/usr/bin/env node
// 💭 你懂我吗 (game-save `nd`): live checks against the real backend. Run pack step P5, right after the function
// deploy, and only with the owner's OK for the sitting. Later it lives in the repo as supabase/test-nd.mjs.
//
// What has to hold, live: the server's Singapore date; today's and yesterday's rounds open, others not; a pick that
// can't change; TA's pick hidden until mine is saved; the nudge once a day; each coin kind once; no love points;
// another couple sees nothing; a session token can't go round the function to Postgres.
//
// Registers throwaway couples (prefix `t…_nd_`, removed by cleanup-test-accounts.mjs). Never a real account.
//   node ".claude/team/review/nd-server/test/test-nd-live.mjs"

// ND_DRYRUN_BASE: only for dryrun.sh (a local stand-in on 127.0.0.1); unset, this is the live project
const BASE = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.ND_DRYRUN_BASE || "") ? process.env.ND_DRYRUN_BASE : "https://yvllstktmjoedfsgojgs.supabase.co";
const FN = `${BASE}/functions/v1`;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB";   // public (the app's)

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail = "") {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const section = (t) => console.log(`\n=== ${t} ===`);

async function call(path, { method = "GET", token, body } = {}) {
  const headers = { apikey: KEY, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${FN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, text };
}
const ndGet = (tok, slot) => call(`/game-save?game=nd&slot=${slot}`, { token: tok });
const ndPut = (tok, slot, b) => call("/game-save", { method: "PUT", token: tok, body: { game: "nd", slot, ...b } });
const pick = (tok, slot, day, q, a, g) => ndPut(tok, slot, { op: "pick", day, q, a, g });
const noPicks = (days) => !/"a":|"g":|"k":/.test(JSON.stringify(days || {}));

const sgt = (ms) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const stamp = Date.now();
const u = (n) => `t${stamp}_nd_${n}`;
async function register(name, charId, pairCode) {
  const r = await call("/auth-register", { method: "POST", body: { username: u(name), password: "Pass123!", charId, pairCode } });
  return r.data;
}

async function run() {
  const secs = (stamp + 8 * 3600_000) % 86_400_000 / 1000;
  if (secs < 120 || secs > 86_400 - 300) { console.log("Within minutes of midnight in Singapore: run again after 00:02 SGT."); process.exit(2); }
  const today = sgt(stamp), yday = addDays(today, -1);

  section("setup");
  const a1 = await register("a1", "char1"), a2 = await register("a2", "char2", a1.pairCode);
  const A1 = a1.accessToken, A2 = a2.accessToken;
  check("couple A paired", a1.matchId && a1.matchId === a2.matchId);
  const b1 = await register("b1", "char1"), b2 = await register("b2", "char2", b1.pairCode);
  const B1 = b1.accessToken;
  check("couple B paired", b1.matchId && b1.matchId === b2.matchId && b1.matchId !== a1.matchId);

  section("the server's date, and an empty start");
  let r = await ndGet(A1, "char1");
  check(`today is Singapore's date (${today})`, r.status === 200 && r.data.today === today, r.text.slice(0, 200));
  check("nothing yet: rev 0, no data, no partner, zero stats, nothing due", r.data.rev === 0 && r.data.data === null && r.data.partner === null
    && JSON.stringify(r.data.stats) === '{"streak":0,"best":0,"rounds":0,"ok":0}' && Array.isArray(r.data.due) && r.data.due.length === 0, r.text.slice(0, 200));

  section("yesterday's round (the grace day), written once");
  r = await pick(A1, "char1", yday, "t01", 0, 1);
  check("CS answers yesterday's round → first, pay 1", r.status === 200 && r.data.first === true && r.data.pay === 1 && r.data.partner === null, r.text);
  r = await pick(A1, "char1", yday, "t01", 0, 1);
  check("the same pick again → 200, first: false, pay 0", r.status === 200 && r.data.first === false && r.data.pay === 0, r.text);
  r = await pick(A1, "char1", yday, "t01", 2, 1);
  check("a changed pick → 400 locked", r.status === 400 && r.data.error === "locked" && r.data.mine.a === 0, r.text);

  section("hidden until YY answers");
  r = await ndGet(A2, "char2");
  check("YY sees CS answered yesterday's, not what", r.data.partner && r.data.partner.days[yday] && r.data.partner.days[yday].t > 0 && noPicks(r.data.partner.days), r.text.slice(0, 300));
  r = await ndGet(A2, "char1");
  check("…reading CS's slot directly too", r.status === 200 && noPicks(r.data.data && r.data.data.days), r.text.slice(0, 300));
  r = await ndPut(A2, "char2", { op: "nudge", day: yday });
  check("YY can't nudge before answering → 400", r.status === 400 && r.data.error === "answer first");
  r = await ndPut(A1, "char1", { op: "nudge", day: yday });
  check("CS nudges → first, no coins", r.status === 200 && r.data.first === true && r.data.pay === 0 && r.data.mine.n > 0, r.text);
  r = await ndGet(A2, "char2");
  check("YY sees the nudge, still not the pick", r.data.partner.days[yday].n > 0 && noPicks(r.data.partner.days));
  r = await pick(A2, "char2", yday, "t02", 1, 0);
  check("YY on another question id → 409 other question (t01)", r.status === 409 && r.data.error === "other question" && r.data.q === "t01", r.text);
  r = await pick(A2, "char2", yday, "t01", 1, 0);
  check("YY answers, guessed right → pay 3, and CS's pick comes back", r.status === 200 && r.data.pay === 3 && r.data.partner.a === 0 && r.data.partner.g === 1, r.text);
  r = await ndGet(A1, "char1");
  check("CS sees YY's pick, and the right-guess coins are due", r.data.partner.days[yday].a === 1 && JSON.stringify(r.data.due) === JSON.stringify([yday]), r.text.slice(0, 300));
  r = await ndPut(A1, "char1", { op: "claim", day: yday });
  check("CS claims → pay 2", r.status === 200 && r.data.pay === 2 && r.data.first === true, r.text);
  r = await ndPut(A1, "char1", { op: "claim", day: yday });
  check("a second claim → pay 0", r.status === 200 && r.data.pay === 0 && r.data.first === false);

  section("today's round, the nudge once a day");
  r = await ndPut(A1, "char1", { op: "nudge", day: today });
  check("no nudge before answering today's", r.status === 400 && r.data.error === "answer first");
  r = await pick(A1, "char1", today, "t03", 2, 3);
  check("CS answers today's → pay 1", r.status === 200 && r.data.pay === 1);
  r = await ndPut(A1, "char1", { op: "nudge", day: today });
  check("a second nudge the same day → 400 once a day", r.status === 400 && r.data.error === "once a day", r.text);
  r = await pick(A2, "char2", today, "t03", 3, 2);
  check("YY answers today's, guessed right → pay 3", r.status === 200 && r.data.pay === 3, r.text);
  r = await ndPut(A1, "char1", { op: "claim", day: today });
  check("CS claims today's right guess → pay 2", r.status === 200 && r.data.pay === 2);
  const s1 = (await ndGet(A1, "char1")).data.stats, s2 = (await ndGet(A2, "char2")).data.stats;
  check("both: 🔥 2, rounds 2, 4 right guesses", JSON.stringify(s1) === '{"streak":2,"best":2,"rounds":2,"ok":4}' && JSON.stringify(s2) === JSON.stringify(s1), `${JSON.stringify(s1)} ${JSON.stringify(s2)}`);

  section("closed and future rounds, other people's slots");
  r = await pick(A1, "char1", addDays(today, -2), "t04", 0, 0);
  check("the day before yesterday → 400 closed", r.status === 400 && r.data.error === "closed");
  r = await pick(A1, "char1", addDays(today, 1), "t05", 0, 0);
  check("tomorrow → 400 not open yet", r.status === 400 && r.data.error === "not open yet");
  r = await pick(A2, "char1", today, "t03", 0, 0);
  check("YY can't write CS's slot → 403", r.status === 403);
  r = await call("/game-save", { method: "PUT", token: A1, body: { game: "nd", slot: "char1", rev: 1, data: { v: 1, days: {} } } });
  check("a whole save sent the old way → 400 unknown op", r.status === 400 && r.data.error === "unknown op");
  r = await ndGet(B1, "char1");
  const rb = await ndGet(B1, "char2");
  check("another couple reads nothing of couple A", r.data.rev === 0 && r.data.data === null && r.data.partner === null && rb.data.data === null);

  section("no love points, and no way round the function");
  const ent = await call("/entries", { token: A1 });
  check("couple A has no love-point entries after all of this", ent.status === 200 && Array.isArray(ent.data) && ent.data.length === 0, ent.text.slice(0, 120));
  const rest = async (method, query, body) => {
    const res = await fetch(`${BASE}/rest/v1/game_saves${query}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${A1}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text(); let d; try { d = JSON.parse(text); } catch { d = text; }
    return { status: res.status, data: d };
  };
  const before = (await ndGet(A1, "char1")).data;
  const sel = await rest("GET", "?game=eq.nd&select=*");
  check("a session token reads no nd rows", Array.isArray(sel.data) ? sel.data.length === 0 : sel.status >= 400, JSON.stringify(sel.data).slice(0, 120));
  await rest("PATCH", `?match_id=eq.${a1.matchId}&game=eq.nd`, { data: { v: 1, days: {} } });
  const ins = await rest("POST", "", { match_id: a1.matchId, game: "nd", slot: "zz", data: {} });
  const afterRow = (await ndGet(A1, "char1")).data;
  check("a direct PATCH or INSERT changes nothing", afterRow.rev === before.rev && JSON.stringify(afterRow.data) === JSON.stringify(before.data) && ins.status >= 400, `${ins.status} rev ${before.rev}→${afterRow.rev}`);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log("failures:\n  " + failures.join("\n  ")); process.exit(1); }
}
run().catch((e) => { console.error(e); process.exit(1); });
