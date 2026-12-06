import "@supabase/functions-js/edge-runtime.d.ts";
import { serve, json, getCaller, clientDate, allRows } from "../_shared/util.ts";

const CHECKIN_CAT = "📅 每日签到";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  const caller = await getCaller(req);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const { matchId, admin } = caller;

  if (req.method === "GET") {
    const year = new URL(req.url).searchParams.get("year") || "";

    // Default: every UNSETTLED entry, NEVER filtered by calendar month —
    // filtering by month here once silently hid a whole month of entries the
    // instant the month rolled over without a 月末结算 (CLAUDE.md §3).
    // ?year=YYYY is the 年度回顾 path: settled entries included.
    // Both page past PostgREST's 1000-row cap (allRows): the year path asked
    // for .limit(2000) and quietly got 1000.
    const { data, error } = await allRows<Record<string, any>>((from, to) => {
      let q = admin
        .from("entries")
        .select("id, category_id, category_name, icon, points, note, char, month, date, monthly_id")
        .eq("match_id", matchId);
      q = /^\d{4}$/.test(year) ? q.like("month", `${year}%`) : q.is("monthly_id", null);
      // date has no time part, so same-day entries tie — break by creation
      // time, then by id so the pages never overlap or skip a row
      return q.order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to);
    });
    if (error) return json({ error: "read failed" }, 500);

    return json(data.map((e) => ({
      id: e.id,
      catId: e.category_id,
      catName: e.category_name,
      icon: e.icon,
      pts: e.points,
      desc: e.note,
      charId: e.char || "char1",
      month: e.month,
      date: e.date,
      // 年度回顾 needs to know which entries a history row already counts —
      // "the month has a history row" is not the same thing, because a month
      // can be settled in more than one round.
      settled: !!e.monthly_id,
    })));
  }

  if (req.method === "POST") {
    if (!matchId) return json({ error: "not paired" }, 400);
    const body = await req.json().catch(() => ({}));
    const pts = parseInt(body.pts) || 0;

    const char = body.charId === undefined || body.charId === "" ? "char1" : body.charId;
    if (char !== "char1" && char !== "char2") return json({ error: "bad char" }, 400);

    // A category id from another couple (or a made-up one) is dropped rather
    // than stored: the entry keeps its name and icon, which is all it shows.
    let catId: string | null = null;
    if (body.catId && UUID.test(String(body.catId))) {
      const { data: cat } = await admin.from("categories").select("id")
        .eq("id", body.catId).eq("match_id", matchId).maybeSingle();
      if (cat) catId = cat.id;
    }

    // The phone's own id for the row ('e…'). The app resends a POST whose
    // answer was lost (wifi → 4G mid-answer), and the first one usually
    // landed: one row per (couple, client id), and a resend gets that row back.
    const clientId = typeof body.id === "string" && /^[\w.:-]{1,64}$/.test(body.id) ? body.id : null;

    // Dates are client-authoritative (CLAUDE.md §2) — the server clock is in
    // a timezone behind the users, so only fall back to it if absent. The
    // month label always follows the date (see clientDate).
    const { today, month } = clientDate(body);
    const catName = String(body.catName || "");
    const row = {
      match_id: matchId,
      char,
      category_id: catId,
      category_name: catName,
      category_pts: pts,
      icon: body.icon || "",
      points: pts,
      note: body.desc || "",
      month,
      date: today,
      client_id: clientId,
    };
    const insert = (r: typeof row) => admin.from("entries").insert(r).select("id").single();
    let { data, error } = await insert(row);

    if (error && (error as { code?: string }).code === "23505") {
      // Already there: the same tap resent, or a 签到 the other phone made
      // first for the same person and day (one per day, entries_checkin_once).
      // Either way the row the couple wanted exists — hand back its id, and
      // the phone's ledger counts it once.
      if (clientId) {
        const { data: had } = await admin.from("entries")
          .select("id, char, date, points, category_name")
          .eq("match_id", matchId).eq("client_id", clientId).maybeSingle();
        // The ids are made from the phone's clock ('e' + ms), so two phones
        // CAN make the same one in the same millisecond. Only the same row
        // resent counts as already saved; a different one is a clash.
        if (had && had.char === char && had.date === today && had.points === pts && had.category_name === catName) {
          return json({ id: had.id, success: true, existing: true }, 200);
        }
      }
      if (catName === CHECKIN_CAT) {
        const { data: had } = await admin.from("entries").select("id")
          .eq("match_id", matchId).eq("char", char).eq("date", today)
          .eq("category_name", CHECKIN_CAT).limit(1).maybeSingle();
        if (had) return json({ id: had.id, success: true, existing: true }, 200);
      }
      // A genuine clash of client ids: keep the row, without the id.
      if (clientId) ({ data, error } = await insert({ ...row, client_id: null }));
    }
    if (error || !data) return json({ error: error?.message || "insert failed" }, 500);
    return json({ id: data.id, success: true }, 201);
  }

  return json({ error: "Method not allowed" }, 405);
});
