import "@supabase/functions-js/edge-runtime.d.ts";
import { serve, json, getCaller, allRows } from "../_shared/util.ts";

const SHOP_CAT = "🛒 商店兑换";   // what shop-buy names its deduction

serve(async (req) => {
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const caller = await getCaller(req);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const { matchId, admin } = caller;

  // No 24-row cap: the shared goal, the pet's EXP (and so 小窝币) and
  // 年度回顾 all sum EVERY settled month from this list. A cap would quietly
  // shrink the goal and stall the pet once the couple passed two years of
  // settlements. Rows are ~100 bytes.
  const [{ data, error }, { data: buys, error: e2 }] = await Promise.all([
    allRows<Record<string, any>>((from, to) => admin
      .from("monthly")
      .select("id, month, char1_pts, char2_pts, mode, result_1, result_2, settled_at")
      .eq("match_id", matchId)
      .order("month", { ascending: false })
      .order("settled_at", { ascending: false })
      .order("id")
      .range(from, to)),
    // what each settled month spent in the shop: the goal and the pet count points EARNED, so a 兑换 never
    // lowers them (decided 2026-12-06). The archived rows keep their monthly_id, so this is exact for old months too.
    allRows<Record<string, any>>((from, to) => admin
      .from("entries")
      .select("monthly_id, char, points")
      .eq("match_id", matchId)
      .eq("category_name", SHOP_CAT)
      .not("monthly_id", "is", null)
      .order("id")
      .range(from, to)),
  ]);
  if (error || e2) return json({ error: "read failed" }, 500);
  const spent = new Map<string, { char1: number; char2: number }>();
  for (const b of buys) {
    const s = spent.get(b.monthly_id) || { char1: 0, char2: 0 };
    s[b.char === "char2" ? "char2" : "char1"] -= b.points || 0;   // a deduction is negative points
    spent.set(b.monthly_id, s);
  }

  return json(data.map((m) => ({
    month: m.month,
    char1Pts: m.char1_pts,
    char2Pts: m.char2_pts,
    char1Spent: spent.get(m.id)?.char1 || 0,
    char2Spent: spent.get(m.id)?.char2 || 0,
    mode: m.mode,
    result1: m.result_1,
    result2: m.result_2,
    settledAt: m.settled_at,
  })));
});
