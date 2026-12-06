import "@supabase/functions-js/edge-runtime.d.ts";
import { serve, json, getCaller, unsettledScore, clientDate } from "../_shared/util.ts";

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const caller = await getCaller(req);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const { matchId, charId, admin } = caller;
  if (!matchId) return json({ error: "not paired" }, 400);

  const id = new URL(req.url).searchParams.get("id") || "";
  const { data: item, error: itemErr } = await admin
    .from("shop")
    .select("id, name, icon, pts_cost, active")
    .eq("id", id)
    .eq("match_id", matchId)
    .maybeSingle();
  if (itemErr) return json({ error: "read failed" }, 500);
  if (!item) return json({ error: "Not found" }, 404);
  // Taken off the shelf, or a price the editor never allows (it wants ≥ 1):
  // a negative price would be a purchase that ADDS points.
  if (item.active === false) return json({ error: "inactive" }, 400);
  const ptsCost = item.pts_cost || 0;
  if (ptsCost < 1) return json({ error: "bad price" }, 400);
  const body = await req.json().catch(() => ({}));
  const { today, month } = clientDate(body);

  const currentScore = await unsettledScore(admin, matchId, charId!);
  if (currentScore < ptsCost) {
    return json({ error: "insufficient_points", currentScore, required: ptsCost }, 400);
  }

  // Deduct points via a negative score entry
  const { data: paid, error: payErr } = await admin.from("entries").insert({
    match_id: matchId,
    char: charId,
    category_id: null,
    category_name: "🛒 商店兑换",
    category_pts: -ptsCost,
    icon: item.icon || "",
    points: -ptsCost,
    note: "兑换：" + (item.name || ""),
    month,
    date: today,
  }).select("id").single();
  if (payErr || !paid) return json({ error: payErr?.message || "buy failed" }, 500);
  const undo = () => admin.from("entries").delete().eq("id", paid.id).eq("match_id", matchId);

  // Two buys at once (a double tap, or the iPad too) both pass the check
  // above. Count again with our own deduction in: below zero means another
  // purchase spent the same points first — take ours back. If both see it,
  // both are refused, which is the safe way to lose the race.
  const after = await unsettledScore(admin, matchId, charId!);
  if (after < 0) {
    await undo();
    return json({ error: "insufficient_points", currentScore: after + ptsCost, required: ptsCost }, 400);
  }

  const { data: bagRow, error } = await admin
    .from("bag")
    .insert({
      match_id: matchId,
      char: charId,
      item_name: item.name || "",
      item_icon: item.icon || "",
      pts_spent: ptsCost,
      source_type: "purchase",
      shop_item_id: item.id,
      month,
      acquired_date: today,
      status: "active",
    })
    .select("id")
    .single();
  if (error || !bagRow) {
    await undo();   // no item in the bag: the points must not be gone either
    return json({ error: error?.message || "buy failed" }, 500);
  }

  return json({ success: true, bagItemId: bagRow.id, newScore: after }, 201);
});
