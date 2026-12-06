import "@supabase/functions-js/edge-runtime.d.ts";
import { serve, json, getCaller } from "../_shared/util.ts";

// A birthday is 'MM-DD', or 'YYYY-MM-DD' when a year was given (that year turns
// on 「第 N 个生日」). '' clears it. Anything else is refused rather than
// stored, because the surprise function matches dates against it.
function cleanBirthday(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return "";
  const m = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = m[1] ? +m[1] : 2000;            // 2000 is a leap year, so a bare 02-29 is fine
  if (m[1] && (y < 1900 || y > 2100)) return null;
  const d = new Date(Date.UTC(y, +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? s : null;
}

serve(async (req) => {
  const caller = await getCaller(req);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const { matchId, admin } = caller;

  if (req.method === "GET") {
    // ?room=1 — the 小窝's poll (every 4–30 s while it is open, §7.24) needs
    // only the room; the full answer carries both avatars, which can be most
    // of a hundred KB, every time.
    if (new URL(req.url).searchParams.get("room") === "1") {
      if (!matchId) return json({ configured: false });
      const { data: room, error: roomErr } = await admin.from("config")
        .select("pet_name, pet_species, pet_equipped").eq("match_id", matchId).maybeSingle();
      if (roomErr) return json({ error: "read failed" }, 500);
      return json(room
        ? { configured: true, petName: room.pet_name || "", petSpecies: room.pet_species || "", petEquipped: room.pet_equipped || "" }
        : { configured: false });
    }

    let char1Name = "", char2Name = "", charImg1 = "", charImg2 = "";
    if (matchId) {
      const { data: names, error: namesErr } = await admin
        .from("profiles")
        .select("char_id, username, profile_picture")
        .eq("match_id", matchId);
      // A failed read must not look like "no names, no config": the app
      // would take that for a couple that has never set anything up.
      if (namesErr) return json({ error: "read failed" }, 500);
      for (const n of names || []) {
        if (n.char_id === "char1") { char1Name = n.username || ""; charImg1 = n.profile_picture || ""; }
        else { char2Name = n.username || ""; charImg2 = n.profile_picture || ""; }
      }
    }

    const { data: cfg, error: cfgErr } = matchId
      ? await admin.from("config").select("*").eq("match_id", matchId).maybeSingle()
      : { data: null, error: null };
    if (cfgErr) return json({ error: "read failed" }, 500);

    if (cfg) {
      return json({
        configured: true,
        mode: cfg.mode || "reward",
        rewardTarget: cfg.reward_target ?? 100,
        punishThreshold: cfg.punish_threshold ?? -80,
        startDate: cfg.start_date || "",
        char1Name: cfg.char1_name || char1Name,
        char2Name: cfg.char2_name || char2Name,
        charImg1,
        charImg2,
        goalName: cfg.goal_name || "",
        goalIcon: cfg.goal_icon || "",
        goalTarget: cfg.goal_target ?? 0,
        petName: cfg.pet_name || "",
        petSpecies: cfg.pet_species || "",
        petEquipped: cfg.pet_equipped || "",
        petExp: cfg.pet_exp ?? 0,
        petBase: cfg.pet_base ?? 0,
        petSpendBase: cfg.pet_spend_base ?? null,
        goalBase: cfg.goal_base ?? 0,
        wx1: cfg.wx_1 || "",
        wx2: cfg.wx_2 || "",
        birthday1: cfg.birthday_1 || "",
        birthday2: cfg.birthday_2 || "",
      });
    }
    return json({ configured: false, startDate: "", char1Name, char2Name, charImg1, charImg2 });
  }

  if (req.method === "PUT") {
    if (!matchId) return json({ error: "not paired" }, 400);
    const body = await req.json().catch(() => ({}));

    const { data: existingCfg, error: readErr } = await admin.from("config").select("*").eq("match_id", matchId).maybeSingle();
    // Without this a failed read looked like "no config yet" and the insert
    // below either failed silently or wrote a second, partial row.
    if (readErr) return json({ error: "read failed" }, 500);

    const patch: Record<string, unknown> = {};
    if (body.mode !== undefined) patch.mode = body.mode;
    if (body.rewardTarget !== undefined) patch.reward_target = body.rewardTarget;
    if (body.punishThreshold !== undefined) patch.punish_threshold = body.punishThreshold;
    if (body.startDate !== undefined) patch.start_date = body.startDate;
    for (const [k, col] of [["birthday1", "birthday_1"], ["birthday2", "birthday_2"]]) {
      if (body[k] === undefined) continue;
      const b = cleanBirthday(body[k]);
      if (b === null) return json({ error: "bad birthday" }, 400);
      patch[col] = b;
    }
    if (body.charName1 !== undefined) patch.char1_name = body.charName1;
    if (body.charName2 !== undefined) patch.char2_name = body.charName2;
    if (body.goalName !== undefined) patch.goal_name = body.goalName;
    if (body.goalIcon !== undefined) patch.goal_icon = body.goalIcon;
    if (body.goalTarget !== undefined) patch.goal_target = parseInt(body.goalTarget) || 0;
    if (body.petName !== undefined) patch.pet_name = body.petName;
    if (body.petSpecies !== undefined) patch.pet_species = body.petSpecies;
    if (body.petEquipped !== undefined) patch.pet_equipped = body.petEquipped;
    if (body.wx1 !== undefined) patch.wx_1 = String(body.wx1).slice(0, 190);
    if (body.wx2 !== undefined) patch.wx_2 = String(body.wx2).slice(0, 190);
    if (body.petBase !== undefined) patch.pet_base = parseInt(body.petBase) || 0;
    // a new goal starts from the points the two of you have now, or it is done the moment it is set
    if (body.goalBase !== undefined) patch.goal_base = Math.max(0, parseInt(body.goalBase) || 0);
    // set ONCE, the first time a phone counts points earned rather than net (2026-12-06): the difference between the
    // two at that moment, so the pet's EXP doesn't jump by everything ever spent. The first phone's number stands.
    if (body.petSpendBase !== undefined && (existingCfg?.pet_spend_base ?? null) === null) patch.pet_spend_base = Math.max(0, parseInt(body.petSpendBase) || 0);
    // High-water mark — refuse any write that would lower pet_exp, except
    // the one legitimate reset: adoption, signalled by petBase being set.
    if (body.petExp !== undefined) {
      const newExp = parseInt(body.petExp) || 0;
      const isAdoption = body.petBase !== undefined;
      const currentExp = existingCfg?.pet_exp ?? 0;
      // A phone that still holds the pet from before a re-adoption works its EXP
      // out from the OLD base and would hand the new egg the old pet's growth:
      // the app sends the base it counted from, and a stale one is ignored.
      const staleBase = !isAdoption && body.expBase !== undefined && (parseInt(body.expBase) || 0) !== (existingCfg?.pet_base ?? 0);
      if (isAdoption || (!staleBase && newExp > currentExp)) patch.pet_exp = newExp;
    }

    const { error: writeErr } = Object.keys(patch).length === 0
      ? { error: null }                      // nothing it knows: nothing to write
      : existingCfg
      ? await admin.from("config").update(patch).eq("match_id", matchId)
      : await admin.from("config").insert({ match_id: matchId, ...patch });
    if (writeErr) return json({ error: "save failed" }, 500);

    // Keep the couple name on the match record in sync with display names
    if (body.charName1 !== undefined || body.charName2 !== undefined) {
      const n1 = (patch.char1_name as string) ?? existingCfg?.char1_name ?? "";
      const n2 = (patch.char2_name as string) ?? existingCfg?.char2_name ?? "";
      await admin.from("matches").update({ couple_name: `${n1}_${n2}` }).eq("id", matchId);
    }

    return json({ success: true });
  }

  return json({ error: "Method not allowed" }, 405);
});
