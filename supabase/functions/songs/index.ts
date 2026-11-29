import "@supabase/functions-js/edge-runtime.d.ts";
import { serve, json, getCaller } from "../_shared/util.ts";

// 我们的家 🔊: the couple's own songs (2026-11-30). A song is a file in the private "songs" bucket and a row in `songs`.
//   GET                 → the couple's songs, oldest first: [{ id, char, title, duration, size, at }]
//   GET ?id=…&url=1     → { url } a signed URL to download that one song (1 h)
//   POST {action:'start', title, duration, size, type} → { path, url } a signed URL to upload ONE file to that path
//   POST {action:'done',  path, title, duration}        → the new row, once the file is really there
//   DELETE ?id=…        → only the one who added it
// The function is the only door (RLS on, no policies, a private bucket): every rule is kept here.
const BUCKET = "songs";
const MAX_BYTES = 10 * 1024 * 1024, MAX_SONGS = 20, URL_TTL = 60 * 60;
const TYPES: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/aac": "aac",
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/ogg": "ogg", "audio/webm": "webm", "audio/flac": "flac", "audio/x-flac": "flac" };
const cleanTitle = (t: unknown) => String(t ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
const goodDur = (d: unknown) => typeof d === "number" && isFinite(d) && d > 0 && d < 3600;
const row = (r: any) => ({ id: r.id, char: r.char, title: r.title, duration: r.duration, size: r.size, at: r.created_at });

serve(async (req) => {
  const caller = await getCaller(req);
  if (!caller) return json({ error: "Unauthorized" }, 401);
  const { matchId, admin } = caller;
  if (!matchId) return json({ error: "not paired" }, 400);
  const url = new URL(req.url), id = url.searchParams.get("id") || "";
  const count = async () => { const { count: n } = await admin.from("songs").select("id", { count: "exact", head: true }).eq("match_id", matchId); return n || 0; };

  if (req.method === "GET") {
    if (id) {
      const { data: s } = await admin.from("songs").select("path").eq("id", id).eq("match_id", matchId).maybeSingle();
      if (!s) return json({ error: "not found" }, 404);
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(s.path, URL_TTL);
      if (error || !data) return json({ error: "sign failed" }, 500);
      return json({ url: data.signedUrl });
    }
    const { data } = await admin.from("songs").select("*").eq("match_id", matchId).order("created_at").limit(MAX_SONGS + 5);
    return json((data || []).map(row));
  }

  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (body.action === "start") {
      const title = cleanTitle(body.title), ext = TYPES[String(body.type || "audio/mpeg").toLowerCase()];
      if (!title) return json({ error: "title required" }, 400);
      if (!ext) return json({ error: "not a song file" }, 400);
      if (!goodDur(body.duration)) return json({ error: "bad duration" }, 400);
      if (!(Number.isInteger(body.size) && body.size > 0)) return json({ error: "bad size" }, 400);
      if (body.size > MAX_BYTES) return json({ error: "too big" }, 413);
      if (await count() >= MAX_SONGS) return json({ error: "full" }, 409);
      const path = `${matchId}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data) return json({ error: "sign failed" }, 500);
      return json({ path, url: data.signedUrl });
    }
    if (body.action === "done") {
      const path = String(body.path || ""), title = cleanTitle(body.title);
      // only a path this couple was handed: their own folder, one file name of ours
      const m = new RegExp(`^${matchId}/([0-9a-f-]{36})\\.(mp3|m4a|aac|wav|ogg|webm|flac)$`).exec(path);
      if (!m) return json({ error: "bad path" }, 400);
      if (!title || !goodDur(body.duration)) return json({ error: "bad song" }, 400);
      const { data: list } = await admin.storage.from(BUCKET).list(matchId, { search: `${m[1]}.${m[2]}`, limit: 2 });
      const obj = (list || []).find((o: any) => o.name === `${m[1]}.${m[2]}`);
      const size = obj && obj.metadata ? Number(obj.metadata.size) : 0;
      if (!obj || !size) return json({ error: "file not uploaded" }, 400);
      if (size > MAX_BYTES) { await admin.storage.from(BUCKET).remove([path]); return json({ error: "too big" }, 413); }
      const { data: had } = await admin.from("songs").select("*").eq("path", path).maybeSingle();
      if (had) return json(row(had));   // a resent 'done' (its answer was lost): the same row
      if (await count() >= MAX_SONGS) { await admin.storage.from(BUCKET).remove([path]); return json({ error: "full" }, 409); }
      const { data, error } = await admin.from("songs")
        .insert({ match_id: matchId, char: caller.charId || "char1", title, path, size, duration: Math.round(body.duration * 100) / 100 })
        .select("*").single();
      if (error || !data) { await admin.storage.from(BUCKET).remove([path]); return json({ error: error?.message || "insert failed" }, 500); }
      return json(row(data));
    }
    return json({ error: "unknown action" }, 400);
  }

  if (req.method === "DELETE") {
    const { data: s } = await admin.from("songs").select("*").eq("id", id).eq("match_id", matchId).maybeSingle();
    if (!s) return json({ error: "not found" }, 404);
    if (s.char !== caller.charId) return json({ error: "only the one who added it" }, 403);   // the uploader is the session, not the request
    await admin.storage.from(BUCKET).remove([s.path]);
    await admin.from("songs").delete().eq("id", s.id);
    return json({ ok: true });
  }
  return json({ error: "method not allowed" }, 405);
});
