// 💭 你懂我吗 (game "nd") — the daily question, kept by the server.
// Spec: .claude/team/review/spec-nidongwoma.md · design: .claude/team/review/nd-server/DESIGN.md
//
// One row per person in game_saves (game "nd", slot "char1" / "char2"). Only this file writes it, and only
// through these ops; a phone never sends the save itself:
//   PUT { game:"nd", slot:<mine>, op:"pick",  day, q, a, g }  my answer and my guess for that day's question, once
//   PUT { game:"nd", slot:<mine>, op:"nudge", day }           轻轻提醒: one a day, only while TA hasn't answered
//   PUT { game:"nd", slot:<mine>, op:"claim", day }           the coins that round has earned, each kind once
//   GET ?game=nd&slot=<mine>   → { game, slot, data, rev, by, at, today, partner, stats, due }
//   GET ?game=nd&slot=<TA's>   → { game, slot, data, rev, by, at, today }   (TA's save, hidden as below)
// A PUT answers { ok, first, pay, today, day, mine, partner, rev }. `pay` is the coins to add now, as bits:
// 1 answered (+2), 2 guessed right (+2), 4 a 7th streak day (+2). The phone pays them with gameCoins, so they
// land in 'play'.gc under its 30-a-day cap like every other game's. Nothing here touches love points (entries).
//
// The rules:
//   · the day is the server's Singapore date (UTC+8, no summer time), never the phone's;
//   · a round is open on its own day and the next (the grace day), then closed;
//   · a pick never changes; sending the same pick again is a harmless resend (first: false);
//   · TA's pick for a day reaches me only once mine for that day is saved, so a round I let close stays hidden;
//   · a nudge needs my pick and no pick from TA, at most one per round and one per Singapore day;
//   · each coin kind is claimed once per round (the compare-and-set on my row makes two devices pay once);
//   · 60 days are kept; older ones fold into `tot`, so the counts and the streak carry on.

import { json } from "../_shared/util.ts";
import type { CallerProfile } from "../_shared/util.ts";

type Obj = Record<string, unknown>;
// q question id · a my answer 0–3 · g my guess of TA's answer 0–3 (a "who" question's options are always
// char1 · char2 · both · neither) · t when I answered (Unix seconds, server clock) · n when I nudged TA ·
// c the coin kinds claimed (bits as `pay`) · k 1 if my guess matched TA's answer, 0 if not (set once both exist)
export type Day = { q: string; a: number; g: number; t: number; n?: number; c?: number; k?: number };
// folded from days that left the window: r rounds revealed · k my right guesses · d the newest folded day ·
// run the streak that ended on d · best the longest streak among them
export type Tot = { r: number; k: number; d: string; run: number; best: number };
export type Save = { v: 1; days: Record<string, Day>; tot: Tot };
type Row = { data: unknown; rev: number; updated_by: string; updated_at: string } | null;
type Ctx = { matchId: string; charId: string; admin: CallerProfile["admin"] };

export const KEEP_DAYS = 60;    // days a save keeps (about 5 KB at most, of the 16 KB)
export const CLAIM_DAYS = 7;    // a round's coins can be claimed for a week (TA may answer late, I may open late)
const MAX_BYTES = 16 * 1024;
const TRIES = 4;                // compare-and-set rounds; only my own devices write my row, so a clash is rare
const SGT_MS = 8 * 3600_000, DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const Q_RE = /^[a-z]{1,8}[0-9]{1,3}$/;   // the bank's ids (eat01, q001): ends in a digit, so never a JS key like __proto__
const OPS = ["pick", "nudge", "claim"];

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const four = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3;
const whole = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`
  : JSON.stringify(v);

export const sgtDay = (ms: number) => new Date(ms + SGT_MS).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// The stored save, read defensively (only this file writes it, but a bad row must never become a 500).
export function load(raw: unknown): Save {
  const s = isObj(raw) ? raw : {};
  const days: Record<string, Day> = {};
  const src = isObj(s.days) ? s.days : {};
  for (const d of Object.keys(src).sort()) {
    const r = src[d];
    if (!DATE_RE.test(d) || !isObj(r) || typeof r.q !== "string" || !four(r.a) || !four(r.g)) continue;
    const o: Day = { q: r.q, a: r.a, g: r.g, t: whole(r.t) };
    if (r.n !== undefined) o.n = whole(r.n);
    if (r.c !== undefined) o.c = whole(r.c) & 7;
    if (r.k === 0 || r.k === 1) o.k = r.k;
    days[d] = o;
  }
  const t = isObj(s.tot) ? s.tot : {};
  return { v: 1, days, tot: { r: whole(t.r), k: whole(t.k), d: typeof t.d === "string" && DATE_RE.test(t.d) ? t.d : "", run: whole(t.run), best: whole(t.best) } };
}

const kOf = (mine: Day, theirs: Day) => (mine.q === theirs.q && mine.g === theirs.a ? 1 : 0);
const revealed = (me: Save, ta: Save, d: string) => !!me.days[d] && (me.days[d].k !== undefined || !!ta.days[d]);

// k for every day of mine whose answer from TA is now known (once set, it stays: TA's pick can't change)
export function settle(me: Save, ta: Save) {
  for (const [d, r] of Object.entries(me.days)) if (r.k === undefined && ta.days[d]) r.k = kOf(r, ta.days[d]);
}

// The streak ending on each day, from my oldest kept day to today; the run that ended on tot.d carries in.
export function runs(me: Save, ta: Save, today: string) {
  const at: Record<string, number> = {};
  let best = me.tot.best;
  const keys = Object.keys(me.days).sort();
  if (!keys.length) return { at, best };
  let d = keys[0], run = addDays(d, -1) === me.tot.d ? me.tot.run : 0;
  for (let i = 0; d <= today && i < 5000; i++, d = addDays(d, 1)) {
    run = revealed(me, ta, d) ? run + 1 : 0;
    at[d] = run;
    if (run > best) best = run;
  }
  return { at, best };
}

// Coin kinds a round has earned (bits as `pay`)
function earned(me: Save, ta: Save, day: string, at: Record<string, number>) {
  const r = me.days[day];
  if (!r) return 0;
  const k = r.k !== undefined ? r.k : ta.days[day] ? kOf(r, ta.days[day]) : -1;
  const n = at[day] || 0;
  return 1 | (k === 1 ? 2 : 0) | (n > 0 && n % 7 === 0 ? 4 : 0);
}

// The couple's numbers, from what I may see: a day counts only once both have answered it.
//   streak — the run that ended today, yesterday, or the day before (yesterday's round is still open today);
//   best — the longest run; rounds — rounds revealed; ok — right guesses by both of us, ever (默契树).
export function stats(me: Save, ta: Save, today: string) {
  const { at, best } = runs(me, ta, today);
  const streak = Math.max(at[today] || 0, at[addDays(today, -1)] || 0, at[addDays(today, -2)] || 0);
  let rounds = me.tot.r, ok = me.tot.k + ta.tot.k;
  for (const [d, r] of Object.entries(me.days)) {
    if (!revealed(me, ta, d)) continue;
    rounds++;
    ok += r.k !== undefined ? r.k : kOf(r, ta.days[d]);
  }
  for (const [d, r] of Object.entries(ta.days)) {
    if (r.k !== undefined) ok += r.k;              // TA's k exists only for a day I answered
    else if (me.days[d]) ok += kOf(r, me.days[d]);
  }
  return { streak, best, rounds, ok };
}

// Days of the last week whose coins are earned but not yet claimed: the phone sends `claim` for each.
export function due(me: Save, ta: Save, today: string) {
  const { at } = runs(me, ta, today);
  const out: string[] = [];
  for (let i = 0; i < CLAIM_DAYS; i++) {
    const d = addDays(today, -i), r = me.days[d];
    if (r && earned(me, ta, d, at) & ~(r.c || 0)) out.push(d);
  }
  return out;
}

// Days before the 60-day window leave the save, oldest first, into tot.
export function prune(me: Save, today: string) {
  const cut = addDays(today, -(KEEP_DAYS - 1));
  for (const d of Object.keys(me.days).sort()) {
    if (d >= cut) break;
    const r = me.days[d], shown = r.k !== undefined;
    const run = shown ? (addDays(d, -1) === me.tot.d ? me.tot.run : 0) + 1 : 0;
    if (shown) { me.tot.r++; me.tot.k += r.k as number; }
    me.tot.d = d;
    me.tot.run = run;
    if (run > me.tot.best) me.tot.best = run;
    delete me.days[d];
  }
}

// TA's day as I may see it: the question, when TA answered and nudged; the picks only if I have answered too.
export function hideDay(r: Day, mineToo: boolean): Obj {
  const o: Obj = { q: r.q, t: r.t };
  if (r.n !== undefined) o.n = r.n;
  if (mineToo) { o.a = r.a; o.g = r.g; if (r.k !== undefined) o.k = r.k; }
  return o;
}
export function hide(ta: Save, me: Save) {
  const days: Record<string, Obj> = {};
  for (const [d, r] of Object.entries(ta.days)) days[d] = hideDay(r, !!me.days[d]);
  return { v: 1, days, tot: { ...ta.tot } };
}

export async function nd(method: string, body: Obj | null, slot: string, { matchId, charId, admin }: Ctx): Promise<Response> {
  if (charId !== "char1" && charId !== "char2") return json({ error: "not paired" }, 400);
  if (slot !== "char1" && slot !== "char2") return json({ error: "bad slot" }, 400);
  if (method === "PUT" && slot !== charId) return json({ error: "not your save" }, 403);
  const other = charId === "char1" ? "char2" : "char1";
  const read = async (s: string): Promise<Row> => {
    const { data, error } = await admin.from("game_saves")
      .select("data, rev, updated_by, updated_at")
      .eq("match_id", matchId).eq("game", "nd").eq("slot", s)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  };
  const now = Date.now(), today = sgtDay(now);

  if (method === "GET") {
    let mine: Row, theirs: Row;
    try { [mine, theirs] = await Promise.all([read(charId), read(other)]); } catch (e) { return json({ error: (e as Error).message }, 500); }
    const me = load(mine ? mine.data : null), ta = load(theirs ? theirs.data : null);
    if (slot !== charId) {
      return json({ game: "nd", slot, data: theirs ? hide(ta, me) : null, rev: theirs ? theirs.rev : 0,
        by: theirs ? theirs.updated_by : "", at: theirs ? theirs.updated_at : "", today });
    }
    return json({ game: "nd", slot, data: mine ? mine.data : null, rev: mine ? mine.rev : 0,
      by: mine ? mine.updated_by : "", at: mine ? mine.updated_at : "", today,
      partner: theirs ? hide(ta, me) : null, stats: stats(me, ta, today), due: due(me, ta, today) });
  }

  // ── PUT: one op ──
  const op = String(body?.op ?? "");
  if (!OPS.includes(op)) return json({ error: "unknown op" }, 400);
  const day = String(body?.day ?? "");
  if (!DATE_RE.test(day)) return json({ error: "bad day" }, 400);
  const open = Array.from({ length: op === "claim" ? CLAIM_DAYS : 2 }, (_, i) => addDays(today, -i));
  if (!open.includes(day)) return json({ error: day > today ? "not open yet" : op === "claim" ? "too old" : "closed", today }, 400);
  const q = body?.q, a = body?.a, g = body?.g;
  if (op === "pick" && !(typeof q === "string" && Q_RE.test(q) && four(a) && four(g))) {
    return json({ error: "a pick is q (a question id) with a and g, each 0 to 3" }, 400);
  }

  for (let i = 0; i < TRIES; i++) {
    let mine: Row, theirs: Row;
    try { [mine, theirs] = await Promise.all([read(charId), read(other)]); } catch (e) { return json({ error: (e as Error).message }, 500); }
    const me = load(mine ? mine.data : null), ta = load(theirs ? theirs.data : null);
    let first = false;
    const was = me.days[day];
    if (op === "pick") {
      if (was) {
        if (was.q !== q || was.a !== a || was.g !== g) return json({ error: "locked", today, day, mine: was }, 400);
      } else {
        const hers = ta.days[day];
        if (hers && hers.q !== q) return json({ error: "other question", today, day, q: hers.q }, 409);
        me.days[day] = { q: q as string, a: a as number, g: g as number, t: Math.floor(now / 1000) };
        first = true;
      }
    } else if (!was) {
      return json({ error: "answer first", today, day }, 400);
    } else if (op === "nudge") {
      if (ta.days[day]) return json({ error: "already answered", today, day }, 400);
      if (was.n === undefined) {
        if (Object.values(me.days).some((r) => r.n !== undefined && sgtDay(r.n * 1000) === today)) return json({ error: "once a day", today, day }, 400);
        was.n = Math.floor(now / 1000);
        first = true;
      }
    }
    settle(me, ta);
    let pay = 0;
    if (op !== "nudge") {
      const r = me.days[day];
      pay = earned(me, ta, day, runs(me, ta, today).at) & ~(r.c || 0);
      if (pay) { r.c = (r.c || 0) | pay; if (op === "claim") first = true; }
    }
    prune(me, today);
    const reply = (rev: number) => json({ ok: true, first, pay, today, day, mine: me.days[day],
      partner: ta.days[day] ? hideDay(ta.days[day], !!me.days[day]) : null, rev });

    if (mine && canon(mine.data) === canon(me)) return reply(mine.rev);   // nothing new: no write
    const bytes = new TextEncoder().encode(JSON.stringify(me)).length;
    if (bytes > MAX_BYTES) return json({ error: "save too big", bytes, max: MAX_BYTES }, 413);
    if (!mine) {
      const { error } = await admin.from("game_saves")
        .insert({ match_id: matchId, game: "nd", slot: charId, data: me, rev: 1, updated_by: charId });
      if (!error) return reply(1);
      if (error.code === "23505") continue;   // my other device made the row first: read again
      return json({ error: error.message }, 500);
    }
    // the rev in the WHERE is the compare-and-set, as for every game
    const { data: up, error } = await admin.from("game_saves")
      .update({ data: me, rev: mine.rev + 1, updated_by: charId, updated_at: new Date().toISOString() })
      .eq("match_id", matchId).eq("game", "nd").eq("slot", charId).eq("rev", mine.rev)
      .select("rev");
    if (error) return json({ error: error.message }, 500);
    if (up && up.length) return reply(up[0].rev);
  }
  return json({ error: "busy, try again" }, 409);
}
