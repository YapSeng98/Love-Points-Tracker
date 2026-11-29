#!/usr/bin/env node
// songs — live checks against the real backend (我们的家 🔊: the couple's own songs, 2026-11-30).
//
// What has to hold: a song goes in by a signed upload URL for ONE path in the couple's own folder, and only counts once
// the file is really there; both partners list it and can download it (a signed URL, one song at a time); another couple
// sees nothing and can touch nothing; only the one who added a song can delete it; 20 songs a couple, 10 MB a song; a
// path outside your folder or one never uploaded is refused; a session can't reach the table or the bucket directly.
//
// Registers throwaway couples (prefix `t…`, removed by cleanup-test-accounts.mjs).
//   node supabase/test-songs.mjs

const BASE = "https://yvllstktmjoedfsgojgs.supabase.co";
const FN = `${BASE}/functions/v1`;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB";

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
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const stamp = Date.now(), u = (n) => `t${stamp}_sg_${n}`;
async function register(name, charId, pairCode) { return (await call("/auth-register", { method: "POST", body: { username: u(name), password: "Pass123!", charId, pairCode } })).data; }
// a tiny but real file: a short silent WAV (the bucket wants audio types)
function wav(seconds = 1) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVE", 8); b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}
async function upload(token, title, file = wav(), type = "audio/wav", duration = 1) {
  const st = await call("/songs", { method: "POST", token, body: { action: "start", title, duration, size: file.length, type } });
  if (st.status !== 200) return { st };
  const put = await fetch(st.data.url, { method: "PUT", headers: { "content-type": type, "x-upsert": "false" }, body: file });
  const done = await call("/songs", { method: "POST", token, body: { action: "done", path: st.data.path, title, duration } });
  return { st, put, done };
}

async function run() {
  section("setup");
  const a1 = await register("a1", "char1"), a2 = await register("a2", "char2", a1.pairCode);
  const b1 = await register("b1", "char1"), b2 = await register("b2", "char2", b1.pairCode);
  const A1 = a1.accessToken, A2 = a2.accessToken, B1 = b1.accessToken;
  check("two couples paired", a1.matchId === a2.matchId && b1.matchId === b2.matchId && a1.matchId !== b1.matchId);

  section("refused without a login, and before anything is there");
  check("no login → 401", (await call("/songs")).status === 401);
  const empty = await call("/songs", { token: A1 });
  check("a new couple has no songs", empty.status === 200 && Array.isArray(empty.data) && empty.data.length === 0, JSON.stringify(empty.data));

  section("a song goes in");
  const s1 = await upload(A1, "我们的歌");
  check("start hands a signed upload URL for a path in our own folder", s1.st.status === 200 && s1.st.data.path.startsWith(a1.matchId + "/") && /^https:/.test(s1.st.data.url), JSON.stringify(s1.st.data).slice(0, 120));
  check("the file goes up", s1.put && s1.put.ok, s1.put && String(s1.put.status));
  check("done writes the row, the uploader from the session", s1.done.status === 200 && s1.done.data.title === "我们的歌" && s1.done.data.char === "char1", JSON.stringify(s1.done.data));
  const again = await call("/songs", { method: "POST", token: A1, body: { action: "done", path: s1.st.data.path, title: "我们的歌", duration: 1 } });
  check("a resent done gives the same row, not a second one", again.status === 200 && again.data.id === s1.done.data.id);
  const l2 = await call("/songs", { token: A2 });
  check("the partner lists it", l2.status === 200 && l2.data.length === 1 && l2.data[0].id === s1.done.data.id);
  const url = await call(`/songs?id=${s1.done.data.id}&url=1`, { token: A2 });
  const dl = url.status === 200 ? await fetch(url.data.url) : null;
  check("the partner downloads it (a signed URL for that one song)", dl && dl.ok && (await dl.arrayBuffer()).byteLength === wav().length);

  section("what is refused");
  const notUp = await call("/songs", { method: "POST", token: A1, body: { action: "start", title: "空的", duration: 1, size: 100, type: "audio/wav" } });
  const ghost = await call("/songs", { method: "POST", token: A1, body: { action: "done", path: notUp.data.path, title: "空的", duration: 1 } });
  check("done for a file never uploaded → 400", ghost.status === 400, JSON.stringify(ghost.data));
  const foreign = await call("/songs", { method: "POST", token: B1, body: { action: "done", path: s1.st.data.path, title: "偷来的", duration: 1 } });
  check("another couple can't claim our file → 400", foreign.status === 400, JSON.stringify(foreign.data));
  const big = await call("/songs", { method: "POST", token: A1, body: { action: "start", title: "太大", duration: 200, size: 11 * 1024 * 1024, type: "audio/mpeg" } });
  check("over 10 MB → 413", big.status === 413);
  const notSong = await call("/songs", { method: "POST", token: A1, body: { action: "start", title: "图片", duration: 1, size: 100, type: "image/png" } });
  check("not an audio file → 400", notSong.status === 400);
  const noTitle = await call("/songs", { method: "POST", token: A1, body: { action: "start", title: "  ", duration: 1, size: 100, type: "audio/wav" } });
  check("no title → 400", noTitle.status === 400);
  const bl = await call("/songs", { token: B1 });
  check("another couple lists nothing of ours", bl.status === 200 && bl.data.length === 0);
  const bu = await call(`/songs?id=${s1.done.data.id}&url=1`, { token: B1 });
  check("…and gets no URL for it → 404", bu.status === 404);
  const bd = await call(`/songs?id=${s1.done.data.id}`, { method: "DELETE", token: B1 });
  check("…and can't delete it → 404", bd.status === 404);
  const pd = await call(`/songs?id=${s1.done.data.id}`, { method: "DELETE", token: A2 });
  check("the partner can't delete a song they didn't add → 403", pd.status === 403);

  section("straight to the table and the bucket with a session token");
  const sel = await fetch(`${BASE}/rest/v1/songs?select=*`, { headers: { apikey: KEY, Authorization: `Bearer ${A1}` } });
  const rows = await sel.json().catch(() => null);
  check("the table gives a session nothing", Array.isArray(rows) ? rows.length === 0 : sel.status >= 400);
  const obj = await fetch(`${BASE}/storage/v1/object/songs/${s1.st.data.path}`, { headers: { apikey: KEY, Authorization: `Bearer ${A1}` } });
  check("the bucket gives a session nothing directly", obj.status >= 400, String(obj.status));

  section("twenty at most");
  for (let i = 2; i <= 20; i++) await upload(A1, "歌 " + i);
  const full = await call("/songs", { method: "POST", token: A1, body: { action: "start", title: "第 21 首", duration: 1, size: 100, type: "audio/wav" } });
  check("the 21st is refused → 409 full", full.status === 409 && full.data.error === "full", JSON.stringify(full.data));
  const n20 = await call("/songs", { token: A2 });
  check("…with 20 listed", n20.data.length === 20, String(n20.data.length));

  section("deleting");
  const del = await call(`/songs?id=${s1.done.data.id}`, { method: "DELETE", token: A1 });
  const gone = await call(`/songs?id=${s1.done.data.id}&url=1`, { token: A1 });
  check("the one who added it deletes it, and it is gone", del.status === 200 && gone.status === 404);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log("failures:\n  " + failures.join("\n  ")); process.exit(1); }
}
run().catch((e) => { console.error(e); process.exit(1); });
