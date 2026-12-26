# 恋爱积分簿 — Engineering & Design Rules

Read this before changing anything. Every rule below exists because something
actually broke in production and the user had to report it. Re-reading this is
cheaper than shipping the same bug twice.

---

## 0.0 🗄 The backend is Supabase (migrated 2026-09-11)

The app ran on a free ServiceNow PDI until 2026-09-11. It now runs on
**Supabase** — Postgres, Auth, Storage, Edge Functions. Everything under
`servicenow/` is **history**: the resource scripts there are the source the
port was made from, and are no longer deployed or called by anything. Don't
edit them, and don't take their field names as current.

```
app.js ── HTTPS ──► yvllstktmjoedfsgojgs.supabase.co
                     ├── /functions/v1/*   29 Edge Functions (supabase/functions/)
                     ├── Postgres          14 tables, RLS on all of them
                     ├── Auth              hashed passwords, JWT + refresh
                     └── Storage           "photos" bucket, private
```

**Table names dropped the `u_` prefix and the `u_love_` table prefix**:
`u_love_entry` → `entries`, `u_love_bag` → `bag`, `u_love_auth` → split into
Supabase `auth.users` + a `profiles` row. Columns likewise: `u_pts_cost` →
`pts_cost`. Two renames are not mechanical: `u_desc` → `description`
(`desc` is a reserved SQL keyword), and `bag.u_shop_item` split into
`shop_item_id` (uuid FK) and `decor_item_id` (text catalog id) because
furniture stores a catalog id where a purchase stores a row id.

**The JSON contract did not change.** Every function returns the same shape
its ServiceNow resource did — that is why `app.js` kept all ~30 call sites.
`snFetch` translates the old paths onto function slugs (`/entries/{id}` →
`entries-id?id=…`). If you add an endpoint, add the translation too.

Things that are now true and were not before:

- **Writes only happen inside Edge Functions.** RLS is `SELECT`-only for
  clients on every table, so a session token cannot write to Postgres
  directly. Functions use the service-role key and bypass RLS — which means
  **the function is the only thing enforcing a business rule**. There is no
  second line of defence; if a check is missing there, it is missing.
- **Access tokens expire** (~1h) where the ServiceNow key never did.
  `snFetch` refreshes once on a 401 and retries. Anything else talking to
  the API needs the same, or it dies after an hour.
- **Changing a password revokes every session.** Any endpoint that changes
  one must hand back a fresh session, or the caller is logged out by its own
  success. See `auth-password`.
- **Usernames match case-insensitively** — GlideRecord did, Postgres `=`
  does not, and a lowercase login started reporting "账号不存在". Look up
  with `ilike`, and build the synthetic Auth email from the **stored**
  username, never the typed one.

---

## 0. The two questions to ask before writing code

1. **Is this logically correct for BOTH partners?** This is a two-account app.
   Every feature must be reasoned about from *each* person's screen, not just
   the one you're imagining.
2. **Would this feel good to actually use?** The user cares that the app is
   attractive and doesn't feel boring. "It works" is not done. Sizing,
   spacing, motion, and copy are part of correctness here.

---

## 1. 💥 Recurring bug patterns (each has bitten us more than once)

### 1.1 Generic CSS class names collide — ALWAYS scope
**Happened four times.** Bare, short class names in a single global
stylesheet silently apply to unrelated components.

| Incident | Symptom |
|---|---|
| `.sun` (ambient sky) vs `.cal-cell.sun` (Sunday) | Sunday cells grew rotating sun rays and flew out of the calendar grid |
| `.c1`/`.c2` (clouds) vs `.dot.c1` (pet legend) | A blue ball drifted across the screen every 22s |
| `.star` | Same family of risk |
| `.bdf-back` (prep-sheet back button) vs a crown modifier | YY's birthday crown shrank to 19px and floated off her head — a *prefixed* name still collides inside its own feature; grep before naming a modifier |

**Rule:** any decorative/ambient class MUST be scoped to its container
(`.sky-bg .sun`, `.clouds-bg .c1`). Never introduce a new top-level class
shorter than ~6 characters or named after a common concept (`sun`, `star`,
`dot`, `c1`, `box`, `row`).

**Detection:** the layout tests scan every element for unexpected inherited
animations. Run them after any CSS change.

### 1.2 `::after` / `::before` paint ABOVE sibling elements
The room floor was a `::after` on `.pet-room`, so it covered the pet's legs
**and swallowed taps** — poking the pet silently did nothing.

**Rule:** any decorative pseudo-element layered over content needs explicit
`z-index` AND `pointer-events: none`.

### 1.3 Overlay z-index must beat the page underneath
A modal opened from a full-screen page (z-index 90) was invisible because the
default modal z-index is 80.

**Rule:** modals opened from `.shop-page` / `.letter-page` / `.pet-page` need
an explicit higher `z-index` inline.

### 1.4 Toasts stole taps
`.toast` sat at z-index 200 for 2.5s and blocked buttons underneath.

**Rule:** anything purely informational gets `pointer-events: none`.

---

## 2. 📅 Dates are client-authoritative — never compute them server-side

The ServiceNow instance ran in a timezone **behind** the users (UTC+8), so
`new GlideDateTime().getLocalDate()` was *yesterday* for most of their day.
This shipped a bug where purchases were dated one day early.

Supabase runs in UTC, which is the same hazard wearing a different hat: an
entry logged at 01:00 in Singapore is still "yesterday" to the server. The
rule did not change with the backend and must not be relaxed because the
new one "looks" more correct.

(The one deliberate exception is the sealed 周年悄悄话 — §7.258.)

**Rule:** the app sends its own local `date`/`month` in the request body;
the function only falls back to the server clock when the client omits it.
`clientDate()` in `supabase/functions/_shared/util.ts` is the one
implementation — use it rather than writing the check again. Applies to:
`entries`, `shop-buy`, `bag-use`, `bag-claim`, `letters`, `photos`,
`decor-buy`.

Use `todayStr()` / `monthKey()` in `app.js`. **Never** `toISOString()` — it's
UTC and rolls a day early for UTC+8 users.

---

## 3. 🗓 Entries are scoped by "unsettled", NEVER by calendar month

`month` is a *label*, not a filter.

The original `GET /entries` filtered `month == current month`. The moment
the real-world month rolled over without a 月末结算, an entire month of
entries became invisible and the score silently reset to 0 — the user thought
their data had been deleted.

**Rules:**
- `entries` (GET) returns everything with `monthly_id` NULL. No month filter.
  The partial index `entries_unsettled_idx` is built for exactly that query.
- Score-sum queries in `shop-buy` and `bag-claim` must match, or a purchase
  the UI shows as affordable gets rejected as "insufficient points". Both now
  call the single shared `unsettledScore()` in `_shared/util.ts` — it was
  made shared *because* two copies of this rule are what drift apart.
- Settling stays per-month: the frontend groups entries by their own `month`
  and calls settle once per group, so a missed month becomes its own history row.
- **Never auto-settle the current, still-running month.** Past months are swept
  automatically; the current month is opt-in via a checkbox, default OFF when
  there are older months pending.

### 3.1 The month label is DERIVED from the date — never a second input

Reported 2026-10-01: four entries dated 9/30, logged on 10/1, were left out of
September's settle. `submitEntry` sent `month: S.month` ("the month right
now") beside the date the couple picked, so they were labelled October — and
settle archives **by label**. The label was a second source of truth for a fact
the date already holds.

- `clientDate()` returns `month = date.slice(0,7)` whenever a date is present;
  `entries` POST uses it, and `entries-id` PUT moves `month` with `date`.
- Before this, an entry posted without `month` was stored with an **empty**
  label, which no settle could ever find — while the settle answered
  `alreadySettled` and the app believed it. Nothing in the app hit it; the
  suite did.
- A month can therefore be settled more than once (a 补记 after its first
  settle). That is legitimate: count months as `new Set(rows.map(r=>r.month))`,
  never `rows.length` (pet EXP is 结算月数×100, the 坚持 badges are months), and
  sum rows per month with `+=`.

### 3.2 A settle archives exactly what the phone counted

The stored totals are added up on the phone; the archive is the server's
pending set. If they differ, points vanish silently. So:

- The app sends `seen: [[id, pts, char], …]`; `monthly-settle` answers **409
  stale** unless it is exactly the pending set, and writes nothing. The app
  refreshes and reopens the preview.
- The archive UPDATE carries `.is("monthly_id", null)`; a concurrent second
  settle claims zero rows and deletes its own history row (detach first, then
  delete). Verified with four simultaneous settles × ten rounds.
- A settled entry is read-only (`entries-id` → 409 `settled`).
- `/history` is not capped — everything that sums it needs every row.
- Each `/entries` row carries `settled`; 年度回顾 uses it rather than guessing
  from "this month has a history row".

`tools/settle-test.js` replays all of it in a browser (mocked server for the
409 path); `supabase/test-full.mjs` § "settle — month follows the date…"
attacks the live functions.

---

## 4. 🐣 Derived-state rules (badges, recap, pet)

Prefer **deriving** state from existing data over storing it — it can't drift,
and it needs no schema migration. But watch these traps:

1. **Monotonic values need a stored floor.** Pet EXP is derived, but
   punishment-mode settlements archive negative totals and deleting a photo
   claws back its EXP — both would shrink the pet. Solution: store a
   high-water mark that the server refuses to lower.
2. **A "starts from zero" feature needs a baseline snapshot.** The pet stores
   `pet_base` at adoption so it doesn't inherit months of history and hatch
   at max level.
3. **Settlement empties `/entries`.** Anything derived from recent entries
   (e.g. pet mood) collapses the instant a month is settled. Mood counts a
   recent `settledAt` as activity to compensate.
4. **A "sad/empty" state must be reachable.** Pet mood had a baseline of 30
   but the sad threshold was 20 — the entire come-back-and-play mechanic was
   dead. Check that every state in a state machine can actually occur.
5. **Rebase EVERY value derived from a number you rebase.** `pet_base` made
   pet EXP start at 0, but 小窝币 was still computed from the *raw* lifetime
   score — so the screen showed `EXP 0` and `🪙 691` side by side. When you
   introduce a baseline, grep for every reader of the pre-baseline value.
6. **Resetting one side of a ledger creates hidden debt.** Re-adopting reset
   EXP (and therefore coins *earned*) to 0 while the *spent* total still
   counted every piece of furniture ever bought. A room furnished for 300
   coins silently owed 600 EXP before a single coin reappeared, with nothing
   on screen explaining the wait. Reset both sides together, or forgive the
   other side explicitly (`eq.sf`).

---

## 4.4 🎁 Year-locked keepsakes — how the room stays new without a job

Each big festival gets one piece tagged `year: 2026` on top of the pieces that
return annually. It is on sale **only in that year**; miss it and it is gone,
buy it and you keep it forever. That is what makes the room a memory box
rather than the same five things every December.

Crucially this is how "new stuff every year" happens **with no scheduled job
and no API**: future years are *drawn ahead of time* and sit dormant in the
catalog until their own year. 2026/2027/2028 are stocked. The art is reviewed
once, now, instead of trusting an unattended generator later — which matters,
because 3 of the first 21 drawings had to be redrawn and every test passed on
all three.

`season-check.js` therefore watches the **keepsake runway** the same way it
watches `LUNAR`: fewer than 2 years pre-drawn *fails* the monthly job.

---

## 4.6 🔑 The saved room stores CODES, not ids

`pet_equipped` holds a two-letter `k` per piece, never the id. Ids are
readable (`mooncake_box_27`) but average 11 characters, and at 32 pieces they
alone cost **349 of the 1000** the field allows — a fully furnished room hit
**939/1000, 6% spare**, which two more years of keepsakes would have pushed
into silent truncation. Codes took the same room to **651/1000**.

- `k` is **explicit in the catalog and must never be reassigned** — it is the
  only link between a saved room and its furniture.
- `parseEquipped` accepts a code *or* a bare id, so rooms saved before codes
  existed keep loading; they convert on the next save.
- An unknown code is preserved verbatim, never guessed at.
- Ids stay untouched because the `bag` rows reference them (`decor_item_id`).

---

## 4.5 🗄 Fixed-size fields vs. unbounded user content

> **The constraint is gone; the lesson is not.** Postgres `text` is unbounded,
> so none of the specific limits below still apply. Kept because the failure
> mode — content that grows without bound written into storage that has a
> ceiling — recurs anywhere there is a cap, and because it explains why the
> room is still encoded compactly (§4.6) and why `saveEquipped` still
> validates. Read it as "why the code looks like this", not "what to check".

`u_pet_equipped` was `String(1000)`. It was sized when the room had fixed slots
and the design doc promised "<200 chars, safe". Then free placement added
`x/y/scale` per piece and the catalog grew every season — the verbose encoding
hit the ceiling at **21 items**, and ServiceNow **truncates silently**, which
fed `parseEquipped` invalid JSON and reset the couple's entire room to the 3
starter pieces. Total, silent data loss.

Whenever user content accumulates into a fixed-size field:

1. **Encode compactly.** `"id,x,y"` (scale omitted when it's 1) costs ~21
   chars vs ~45 for `{"i":…,"x":…,"y":…,"s":…}` — capacity 21 → 36 items.
2. **Guard before mutating.** `placeDecor` refuses the piece *before* it lands
   in the room, so nothing appears that would vanish on the partner's refresh.
   `saveEquipped` returns `false` rather than letting the field truncate.
3. **Salvage on parse failure.** `salvageEquipped` regexes out every complete
   record, so a truncated blob loses the tail — never the whole room.
4. **Budget against catalog GROWTH, not today's size.** "It'll always be
   small" is how this bug was born.

---

## 4.6 🖼 Every icon needs a fallback — and a reserved column

The 穿戴 shop tiles rendered as blank grey boxes: outfits carry neither an
`art` emoji nor a colour swatch (they're SVG drawn onto the pet), so they fell
through `decorArtHtml`'s final `#DDD` default. You could not tell 派对帽 from
小红围巾 except by reading the name.

Sweeping for the same shape found a second one: a reward or punishment saved
without an icon rendered `.tier-icon` at **zero width**, knocking that row out
of line with every other row.

**Rules:**
- Every `${…icon}` interpolation of *user-editable* data gets a `|| 'default'`.
  Categories/entries `📌`, rewards/shop `🎁`, punishments `⚠️`, goal `🎯`.
  Icons from a hardcoded internal table (achievements, species) don't need one.
- Icon containers get a `min-width`, so an empty one still holds its column.
- A preview must show the *real thing*: wallpaper renders its actual gradient,
  floors composite their semi-transparent tone over an opaque base (painted
  straight onto the card they washed out and looked identical), and outfits
  draw the actual SVG on a little head.
- `icon_sweep.js` walks 19 screens × both themes and fails on any icon element
  that has no text, no background and no child `svg/img`. Extend the screen
  list whenever a new screen is added — 奖惩表 was missing from the first
  version, which is exactly why the tier bug survived it.

---

## 5. ⚡ Performance: never refetch photos casually

`GET /photos` returns full base64 images. Pulling them on every home refresh
re-downloads **megabytes on mobile data**.

**Rules:**
- History (small summaries) may refetch freely.
- Letters and photos load once per data source; cached in `S`.
- Only views that report exact counts (badges, year recap) force a reload.
- **Invalidate the cache in `Data.init()`** — `boot()` runs a refresh *before*
  login, which otherwise latches the cache on an empty dataset for the whole
  session.

---

## 6. 👫 Two-account correctness (test both sides, always)

Classify every piece of data explicitly:

| Shared — must be byte-identical for both | Per-person — must differ |
|---|---|
| config, mode, targets, names | bag / bag history |
| entries ledger, categories | milestone claim flags (`claimed_1/2`) |
| rewards & punishments lists | the character you're scoring for |
| history, shop, letters, photos | |
| shared goal, pet (name/species/EXP) | |
| 我们的家: house level, garden, album (`game_saves`) | who watered a pot today (one bit each) |
| | game progress — 一起回家 levels/stars/times, levels paid, 接零食/翻牌 records (`game_saves` 'play', a slot each: the partner may read, only the owner writes) |
| | where each of you stands in the house (live only) |

Anything shared is scoped by `match_id`; anything per-person also by `char`.
Cross-couple access must return 404 or an empty list — never another couple's
data. Section 26 of the test suite enforces all of this.

**"Who am I" is the login — `_me()` — never `S.activeChar`.** `S.activeChar`
is the home page's *whose-points* switch, and tapping the partner's portrait
to add points for them flips it. Points, claims and check-ins follow the
switch on purpose. Authorship does not: with the switch on the partner, a phone
wrote its weather into the partner's `wx_` slot, showed its own weather as
theirs, and stamped letters and photos as written BY the partner — who then
found a letter "from herself", while the writer could unseal it and use up
her 未拆. Found 2026-10-27 from one wrong line on a weather card; the
birthday and the anniversary film had made the same mistake earlier.

The server now takes the author from the **session**, not the request
(`letters`, `photos`), and `letters-id` lets only the writer rewrite or
delete a letter and only the other partner open it. `tools/identity-test.js`
replays all of it on the live backend with the switch flipped. Any new
"mine/theirs" or "written by" goes through `_me()` in the app and
`caller.charId` in the function.

---

## 7. 🎨 Design rules

- **Size things relative to each other, never in absolute px.** Room furniture
  is `calc(var(--pet-h) * ratio)`; hardcoded 30–40px made a room of toys.
  See `docs/PET_GAME_DESIGN.md` §4.1.1 for the ratio table.
- **Ground floating objects.** Anything on a surface needs a drop shadow or it
  reads as a sticker.
- **Both themes, every time.** Light and dark are both first-class. Check any
  new surface in both; the pet room needed its own dark palette.
- **Respect `prefers-reduced-motion`** for any new animation.
- **Vector, not raster.** Characters and furniture are SVG — a few KB, sharp at
  any size, animatable, nothing to host. Photos are only ever *user* content.
- **Distinct silhouettes.** Four pet species all looked identical because their
  ears were drawn behind the head. If variants share a body, the difference
  must be visible in the outline.

---

## 7.1 🪑 Furniture art

Pieces are **hand-drawn SVG**, not emoji. Emoji render differently on every
platform, can't follow the theme, and sat next to the pet's own vector art
looking like a sticker sheet.

- One shared language: soft fill, a darker outline of the same hue, one white
  highlight, and a `0 0 100 100` viewBox so the `ratio` table keeps sizing
  everything. `_ds()` wraps it; `.decor-svg { width:1em }` means the room's
  `font-size: calc(var(--pet-h) * ratio)` math is untouched.
- `art` (emoji) stays on every item as the fallback, and the shop/room both
  prefer `svg` when present.
- **Draw it, then look at it at real size.** The first pass shipped a bed that
  read as a fragment, roses that read as a lollipop, and a zongzi that read as
  a tent. None of that shows up in a passing test — only in the art sheet.
- `artsheet.js` renders the whole catalog on one page. Regenerate it after any
  art change and actually look.

## 7.15 🌗 Time of day, moon phase and weather

The whole app follows the **device** clock — `html[data-theme]` and
`html[data-period]` (`morning|day|dusk|night`) are both stamped pre-paint in
index.html so there is no flash, then kept in sync by `applyTheme()` and a
60-second tick that catches the app being left open across a boundary.

- Default mode is `time`: 夜晚 turns dark on its own. `light`/`dark`/`auto`
  remain in 设置 as overrides, and **period is stamped in every mode** — a
  forced-light night still shows the moon, and 黄昏 is a light theme that must
  show a low sun, not a midday one. Gate sky art on `data-period`, never on
  `data-theme`.
- **The moon is the real moon.** `moonInfo()` uses the mean synodic month from
  a known new moon, so it is a full disc on 农历十五 and dark on 初一, and
  unlike `LUNAR` it never runs out of years. Verified against the 15 festival
  dates the app already knows (中秋 99–100% lit, 春节 0%).
- **Weather** comes from Open-Meteo, located by **device timezone** — no GPS
  prompt for a decoration, and it follows you when you travel. Cached 20 min.
  Every failure path is silent: offline or blocked just leaves the app exactly
  as it looks today.
- Furniture is **never** changed by time or weather — only by what the couple
  bought. Seasons change light, sky, wall/floor tint, the window and the pet's
  lines; a bought wallpaper always beats the seasonal one.

Two bugs worth remembering, both invisible to green tests:
1. **A test that encodes the implementation's own convention proves nothing.**
   The moon shipped inverted (new moon drawn as a full disc) and the test
   passed, because it asserted the sweep flag rather than what was lit. It now
   asserts via `isPointInFill` — actual lit geometry.
2. **`translate` percentages resolve against the element, not the parent.**
   Window raindrops moved 150% of their own 11px and never crossed the pane.

---

## 7.16 👀 Telling the couple something changed

Seasonal stock appears and vanishes on its own, so without a nudge a whole
festival can pass unnoticed.

- **Name a drop after the FURNITURE's season, not the current theme.** 中秋
  stock opens 09-05 but the 中秋 theme only starts 09-21 — for two weeks the
  card announced 「秋来啦」 over a tray of mooncakes.
- **Seed the "seen" baseline on first run.** `decor_seen` starts as everything
  currently in stock, otherwise an existing couple updates and meets 18 NEW
  badges at once, which makes the badge meaningless. Only stock that appears
  *later* is new.
- **Mark seen on the way OUT of the shop** (`closeDecor`), never during
  render — marking while rendering clears the badge in the frame it appears.
- Limited pieces carry a 下架 countdown; "还有 16 天" counts the last day as
  still available.
- These markers are device-local and deliberately NOT synced: each partner
  deserves their own heads-up.

## 7.17 🌦 Sharing weather between partners

`wx_1` / `wx_2` — **one slot per partner**, each phone writing only its
own. A single shared blob would let two simultaneous writes lose each other.
Payload is `{"k":kind,"h":localHour,"at":epochMs}`; entries older than 3h are
ignored so a partner who hasn't opened the app shows nothing rather than
stale sun. Weather is display-only and stays out of `_roomSig()`, so a change
in the weather can never raise a false 「对方改了小窝」 banner — verified with
two partners in different cities in `split_weather_test.js`.

---

## 7.21 🤖 What can and cannot be automated about seasonal content

Three separable problems. Only two of them a schedule can solve.

| | automatable? |
|---|---|
| Knowing a festival is coming | **yes** — `tools/season-plan.js`, free |
| Shipping it without a deploy | yes, if the catalog moves to JSON (not done) |
| **Producing art that looks good** | **no** |

The third is the one that matters. Of the twenty-one pieces drawn by hand,
**three had to be redrawn** — a bed that read as a fragment, roses that read
as a lollipop, a zongzi that read as a tent — and **every automated test passed
on all three**. `art_verify.js` checks viewBox, shape count, no NaN, correct
in-room sizing; none of that can tell you a drawing is ugly. It was only caught
by rendering `artsheet.js` and looking.

So generation may be automated one day; **approval may not**. Any future
drafting step must open a PR with a rendered art sheet, never merge itself.

The shipped workflow is deliberately the free half: GitHub-official actions
only, built-in `GITHUB_TOKEN`, no API keys, no third-party actions. It opens
**one issue per season** (deduped by label + title) when a festival is within
45 days and under-stocked, with the exact sentence to paste to Claude. Runs on
the 1st and the 15th so a 45-day lead is never straddled by a monthly gap.

---

## 7.2 🗓 Seasonal content has no scheduled job — on purpose

`currentTheme()` reads the device clock, so 中秋/圣诞/新年 arrive by themselves
with nothing running anywhere. Two things still rot quietly, and
`tools/season-check.js` (monthly GitHub Action) watches both:

1. **`LUNAR` runs out.** Past its last listed year, `_themeActive` returns
   false and the lunar festivals silently stop happening — no error. Currently
   covered to **2030**. This *fails* the job.
2. **A season with one piece of furniture** feels empty when it arrives (中秋
   shipped like that). This only *reports* — it's a backlog, not a breakage.

The job needs no laptop. It cannot design furniture — that still needs a
conversation.

---

## 7.23 🌙 A season is not a time of day

夏's particle was `☀️`, so at 21:45 little suns drifted through a pitch-dark
room while the window correctly showed the moon. A theme describes the time of
*year*; anything in it that implies time of *day* needs a night variant.
`themeParticle(th, d)` returns `nightParticle` after dark — summer gets
fireflies `✨`. Every other particle (leaves, snow, hearts, lanterns, 红包)
reads fine at night and is unchanged. Dusk keeps the sun; it is still setting.

**Overlapping festivals: the narrower window should win.** Chasing the above,
情人节 turned out to be swallowed by 新年 in **2027, 2029 and 2030** — the CNY
window is 15 days (`span:[-2,12]`) and 2/14 lands inside it, and both sat at
priority 10 where the first one listed wins. For a couples app that is the
wrong trade, so 情人节 is priority 12 over a tight 3-day window (02-13→02-15):
it takes the days that matter and hands the rest of the fortnight back to 新年.
When adding a festival, check it against every other window in the table
rather than only against the ambient seasons.

---

## 7.235 🎆 烟花 are drawn, not styled

Asked for 2026-11-17: the fireworks were six box-shadow dots scaling up and
never read as fireworks. `_fireworksStart()` draws them on one canvas in
`.home-fest-layer`: a shell climbs on sparks and bursts into stars thrown out
as a **sphere seen from the side** (dense rim, sparse middle — a flat circle of
evenly spaced dots is what made the old one look like a loading spinner), which
slow, sag, twinkle and die. Peony, two-colour, ring, gold willow, crackle, and
a heart on the couple's days.

- 跨年, 春节 and 周年 get the full show (周年 in pink and gold, hearts among
  them — the user called 12-24's fireworks the most important thing in the
  app); 情人节 a slower one, since it already has its big heart.
- **Night only, by `data-period`** (§7.15) — by day the loop idles on a 1s
  timer and confetti stays the hero. Light adds up (`lighter`) on a dark sky;
  on a forced-light night that washes out to white, so it paints `source-over`.
- **Trails come from fading the canvas, not clearing it** (`destination-out`),
  so the canvas stays transparent and the moon shows through. It is cleared
  outright once idle: an 8-bit fade never quite reaches zero.
- It lives and dies with the festival layer — no canvas and no loop on an
  ordinary night — covers only the top 52% (the rest of the sky is behind the
  cards), and takes no taps.
- Reduced motion keeps the five still dots and starts nothing.

### Shared: one taps, the other sees it

On a firework night, a tap on the open sky launches a shell where the finger
was — and the partner's phone draws **the same one**. What travels is five
numbers: place (as fractions of the sky, since the phones differ in size),
colour, kind, and a seed; each phone grows the identical shell from them
(`_seeded`). Nothing is stored anywhere.

- **The couple's live channel** is Supabase Realtime Broadcast on a *private*
  channel, `couple:<match id>`, spoken over a plain WebSocket (no library).
  Two policies on `realtime.messages` (`supabase/sql/2026-11-17-live-channel.sql`)
  let a session join, hear and send only on its own couple's channel. The
  *public* door to the same topic name is a different channel that anyone can
  use — which is exactly why nothing of ours does.
- It is open **only while a show is on screen**, closed in the background, and
  silent when it fails; an ordinary night opens no connection at all. A refused
  join refreshes the access token once (they last an hour, §0.0) and retries.
- **Never trust the wire**: a place outside 0–1 or an unknown kind is dropped.
- Only empty sky counts: the title row, the open edges of 首页's couple card
  and the gaps between cards (§7.36). Portraits, the days, ♫, ⚙️, the mode
  switch and anything behind an open sheet keep their own taps.
- Found building it: **the sign-in path never called the session-up hook**
  (`flushWeather`) — register and a resumed session did. So after a fresh
  sign-in the weather held at module load (§7.215) waited for the next
  20-minute refresh, and the channel had nothing to open it. Every "the session
  is up" consumer now hangs off that one hook, called from all three paths.

`supabase/test-live.mjs` attacks the channel (no login, another couple's login,
a made-up id, the public door); `tools/fireworks-live-test.js` logs two phones
in and checks the same shell arrives both ways, on different screen sizes.

`tools/season-test.js` §6b reads the canvas pixels back: lit at night in both
themes, dark by day, absent under reduced motion and on ordinary nights.

## 7.28 🎃 秋 · 万圣节 — and what drawing it turned up

Added 2026-10-02 because the shop had **nothing limited for two months**:
中秋 left on 10-05 and 圣诞 arrived 12-05, and no check noticed, because every
season that existed was fully stocked. Now 秋 (10-06 → 11-30, 3 pieces) and
万圣节 (10-12 → 11-02, 5 pieces + the 2026 南瓜小屋 keepsake + 小巫师帽), with
a 万圣节 theme for 10-26 → 11-01.

- **`season-check.js` now reports stretches with no limited stock** (≥30 days,
  backlog only). Next one: **06-26 → 09-04** — summer needs a set before June.
- **Name the drop card after the NEWEST drop, and count only it.** Two drops a
  week apart are both "new" if the shop wasn't opened in between, and the
  card announced the Halloween drop as 「秋限定上架 · 9 件」.
- **Bats imply night** (§7.23 again): they fly across the home sky only at
  dusk/night. The falling particle is candy — a bat tumbling and spinning down
  the room reads as a dead bat.
- **The art sheet caught one drawing**, as it always does: the bat garland was
  a smudge at its real 62px, and near-black bats vanished on the night room.
  Widened to 0.5, bigger bats, dusky purple `_bat()`.
- **A 3-character festival broke the pet header.** The mood chip took ~180px
  of a 390px phone, so 「Lv.5 · 圆满期」 wrapped during 情人节/万圣节 and a
  5-character pet name wrapped every day. The chip now stacks season over mood
  (~105px).
- `season-plan.js` reported 圣诞 as 12-10 (first piece's window, not the
  union), counted future years' keepsakes as stock, and called an open season
  "338 days away". All three fixed.
- `salvageEquipped` dropped every re-stacked piece: its pattern had no slot
  for the signed 5th field (`z`, §7.245).

`tools/artsheet.js` renders the catalog (big + true in-room size, both themes),
a furnished room at day/dusk/night, and the shop tabs. `tools/season-test.js`
walks the calendar: 38 theme boundaries through 2030, the stock calendar, the
drop cards replayed visit by visit, and every festival rendered without errors.

## 7.29 💞 周年 — the couple's own day, and its gift

Added 2026-10-02 for 两周年 on 12-24 — which is also 圣诞's busiest day.

- **Theme `anniv`, priority 15**, above every festival. It is not a MM-DD row:
  `_themeActive` asks `annivOccasion()` (§7.257), so it follows `start_date`,
  also covers every 1000th day (「一千天」), and is simply off while no start
  date is known. `currentTheme()` fills in the name (「两周年」), the number
  for the sky and the first speech line.
- **A theme that depends on the couple needs the config first.**
  `applyTheme()` runs at module load, before login, and after that only on a
  new hour band or a new day — so on 12-24 the home sky would have stayed 圣诞
  for hours after logging in. `refresh()` now re-applies it. Anything else in a
  theme that reads `S.*` has the same dependency.
- **周年礼物** (`anniv: n`) is free and on the shelf for 8 days from the Nth
  anniversary. The window is derived from `start_date` (`_annivGiftWindow`,
  same 2/29 rule) — never a MM-DD in the catalog, which would be a second copy
  of the date (§3.1). Not `free: true` either: that flag means "always owned",
  which would have hung the frame in every room, years early.
- **One frame a year**, drawn by `_annivFrame(n)`: same gold frame and heart,
  a new ribbon and number. Drawn through 四周年 (2028). `season-check.js` fails
  when fewer than two years are drawn; it needs `START_YEAR`, the one fact the
  repo can't derive.
- **A gift has its own `spot`**, centred on the wall above the pet, with later
  years flanking it. The placement grid knows nothing about the window and hung
  the first one straight over it.
- **The shop sorts 🆕 first, newest drop first, and the season card opens the
  shop on its piece's tab.** The gift sat last on 墙面, below the fold, behind
  whichever tab was used last — and behind 圣诞's pieces for anyone who hadn't
  opened the shop since that drop.
- **The seen baseline (§7.16) is seeded on the first open**, in
  `renderSeasonCard`, not lazily at the first `isNewDecor` call. That call
  only happened on the first day with limited stock, so a phone first opened
  on 12-03 (nothing seasonal on sale) seeded it on 12-24, with that day's
  arrivals in it. A 周年 gift is never part of the baseline: a present gets
  announced even on a phone that is set up on the day.
- **Home sky:** a gold foil 「2」 with a small bunch of balloons, placed in px
  from the centre. Spread across the width by %, they sat on the title and
  behind ♫/⚙️. At 360px there are 18px between the title and the 「2」.

`tools/season-test.js` §8 covers all of it: the calendar (other couples, 2/29,
no start date), the shelf, the card → shop → claim path, placement, midnight,
reduced motion, and 360/390/820.

## 7.30 🎂 生日惊喜 — the phone decorates the day, the server opens the film

Built 2026-10-27. Both birthdays live in 设置 (month and day; an optional year
turns on 「第 N 个生日」). From 14 days before, ONLY the partner's phone shows a
card to prepare a letter (≤800), one 生日券 (it lands in the birthday
person's 背包 as `source_type 'gift'`), 3–12 photos and an optional
night-before teaser. All of it is sealed in `surprises` (RLS on, no
policies) behind the `surprise` function, opening at 00:00 in the writer's
zone — the 悄悄话 rule (§7.258).

- **Two clocks.** The phone's date drives decorations only: the `bday` theme
  (priority 16, worded per viewer — 「生日」 on your own phone, 「YY生日」 on
  the partner's), the bunting, crowns on the portrait and the pet, the cards.
  The FILM, and its "watched" flag, only start once the server answers
  `day: true`. A phone date moved to the birthday shows the bunting and
  nothing else, and uses nothing up — the first draft let the app's own
  cake-and-candles part play by the phone's date, which would have marked the
  day as watched and skipped it on the real day.
- **Who am I is the login**, `_me()` = `sn_char`, never `S.activeChar`: that
  is also the home page's "whose points am I adding" switch and can point at
  the partner. The 悄悄话 card and the anniversary film had the same mix-up.
- **The whole day.** The film plays once per phone, then docks as a 🎂 tab on
  the screen edge: tap = replay (after asking the server again), drag = it
  snaps to the nearer edge. It settles only where no SMALL control is
  (buttons under 60% of the width, the nav, 月末结算), checked with
  `elementFromPoint` so controls on hidden pages don't count; overlapping a
  big card's edge is fine. Gone the next day; past ones replay from
  「我们的时光」 (`GET ?list=1`).
- **Opened exactly once.** The opening is a conditional update on
  `opened_at` (the settle trick, §3.2) with the coupon inserted in the same
  step and the opening given back if that insert fails. Three simultaneous
  opens give one coupon.
- **Never over someone typing.** A modal or a focused input at 00:00 glows the
  tab instead; `closeModal` plays it. The anniversary film plays first on a
  shared day. A precise timer fires at 00:00 when tomorrow is your birthday,
  and a phone a few seconds ahead of the server retries for the first minute.
- **Nothing prepared still gets a birthday**: the app's own five scenes, and
  no screen ever says 「对方没写」. The photo heart fills the shape's key points
  first (tip, both lobes, sides), so 3 photos already read as a heart.
- Demo mode runs the function's rules on the phone clock (`_bdayDemo`) so the
  real UI is tested end to end — keep the two in step.
- The bag now escapes item names and looks an item up by id for 使用: a
  coupon title is the couple's own text and can contain quotes.
- **The song is 「生日快乐歌」 as a music box, built from code**
  (`tools/make-birthday-song.js` → `happy-birthday-musicbox.m4a`). The
  melody is public domain; every recording of it is someone's performance and
  this repo is public, so nothing is downloaded. ~56s, it loops, and it starts
  at the candle tap (sound needs a tap). Phone speakers drop everything under
  ~250 Hz, so the bass carries its own harmonics. It was checked by decoding
  the file and reading the pitch at each onset back as the tune — read the
  note that STARTS there (energy after minus before): plain loudest-pitch
  picked up ringing notes and the chords' harmonics and misread six notes.
- **A crown sits on the drawn head, and moves with it.** The first one was
  placed against the portrait's *box*, which is 31% air above the head, and
  stood still while the portrait bobs ~20px (`char-idle`) — on the live site it
  floated a head's height above YY. It now rides a layer the size of the
  portrait running the same animation and delay, with its band at the head
  line (y 41 of 132). YY's sits behind her bow; an uploaded photo has no
  bow and no air, so its crown sits on the top edge. Only a live screenshot
  showed it: every test passed, because they asked "is there a crown" and
  never "is it on the head".

`tools/birthday-test.js` walks it on a faked clock, both phones, every scene
at 360/375/390/430/820 (overflow, button size, thumb reach, font size), the
tab at four widths, typing at midnight, the moved-date case against a mocked
server, and replay. `supabase/test-surprise.mjs` attacks the live function.

## 7.31 ✨ 新外观 (ui3d) — the default look; 经典 is a per-phone choice

Added 2026-11-15 after a full UX walk of every screen, behind a per-phone
switch; made the **default** the next day because the user asked that nobody
should have to switch it. It is a soft-3D and motion layer over the same
screens. 设置 › 外观风格 › 经典 (or `?look=classic`) turns it off for that phone
only — stored in localStorage `look`, never synced — and `lookMode()` treats
anything but a stored `'classic'` as the new look. A prototype was approved
first, built on a snapshot of the real screens, so the decision was made
looking at the app rather than a mock.

**Why the switch looked broken on the user's phone:** an iPhone home-screen
icon runs as its own web app with its own storage, separate from Safari, so
opening `?look=ui3d` in Safari or from a chat never reached the icon. Checked
in WebKit (`~/Library/Caches/ms-playwright/webkit-*/pw_run.sh` — this
playwright-core expects a different build, so pass `executablePath`): link,
reload and the 设置 switch all worked. A per-device setting that is meant for
everyone should be a default, not an instruction.

- **One switch, one stylesheet.** `ui3d.css` holds every rule, all under
  `html.ui3d`, loaded by app.js as `ui3d.css?v=APP_VERSION` only when the look is
  on. The ui3d block in app.js adds only what CSS can't (the ＋ button and its
  sheet, the 月末结算 chip, the nav pill, tilt, the room's light, count-ups);
  everything it inserts carries `data-u3d`, so turning it off removes it all —
  `ui3d-test.js` §6 asserts zero leftovers.
- **Depth from light, not borders:** a top highlight and a coloured shadow on
  every surface, a slow aurora behind the app, clay shading on the portraits
  (an SVG lighting filter, `#u3d-clay`), a raised 3D number on the hero. Only
  transforms and opacity animate; the one blur is the nav bar.
- **UX changes ride the same switch:** ＋ in the middle of the bar (the most
  used action was 1.5 screens down), 月末结算 moves from the floating button that
  covered 签到 every day into the score card (glows when a past month is open or
  in the last three days), ✏️🗑️ appear when a row is tapped (40×40, not 27×33),
  quick-score tiles half the height, 设置 only on the ⚙️.
- **The ＋ sheet is multi-select and saves through `quickEntries()`**, the
  tiles' own path (`quickEntry(id)` is `quickEntries([id])`), after
  `selectChar(who)` — each row is exactly what a tile would have made, so §3's
  month and date rules hold with no second copy. Tiles toggle; picks survive
  switching 加分/扣分 and each tab carries a count of its picks, because a pick
  you can't see is one you save by accident. Nothing is ticked on opening for
  the same reason. All rows are sent together, every one is tried
  (`allSettled`), and the toast says how many failed — one refresh at the end,
  not one per row (§7.4).
- **Parallax never moves a decor piece.** The drag, clamp and placement code
  measure pieces (§7.247, §7.249); a `translate` on them would skew every
  measurement by up to 9px. Only the window, the light and the pet move, and the
  room holds still while a piece is selected or held.
- **State lives at the top of app.js** (`LOOK_KEY`, `_u3d`): render hooks read it
  and some renders run at module load (§7.27's temporal dead zone).
- **Class names are `u3d-`, not `u-`.** Nothing collided yet; §1.1 is about not
  waiting until something does.
- Found by the suite: under reduced motion the flying number was skipped but the
  confetti still burst. Every effect checks `_u3dReduce()`.

- **The opening screen and login card are in it too** (2026-11-15): follows
  day and night, a raised title, the couple clay-shaded on a lit stage, a frosted
  login card under a glossy app icon, a sliding tab pill, 他/她 as cards. The
  splash paints before app.js loads, so index.html's head script stamps
  `html.ui3d` and writes the stylesheet link itself — without that, every open
  flashed the classic splash first. The clay filter `#u3d-clay` lives in
  index.html for the same reason; app.js adds one only if a stale page lacks it.
  The radios are visually hidden inside the cards, so a test must tap the
  label — `page.check()` on the input fails, and so would a real finger.
- **A near-empty screen needs softer light than a busy one.** The home aurora at
  full strength read as smudges on the splash; those screens use their own
  translucent pools (`--u-p1…4`).

- **Sheets and pages joined it on 2026-11-16** (积分表, 历史, 设置, 商店/背包,
  情书, 我们的时光): glass sheets, lit rows that rise in one after another, pill
  tabs. Those rules carry `:root` in the selector — the pre-paint stylesheet
  link sits BEFORE the page's own styles, so an equal-specificity rule would
  lose to the classic dark rules until app.js loads the second link.
- **自定义记分 gets chips, a −/＋ stepper and 今天/昨天** (`_u3dAddForm`). The
  `<select>`, number box and date input stay the source of truth — `submitEntry`
  reads them — and the new controls only drive them, so the save path and the
  （原分类） placeholder are untouched. Rebuilt on every open; 经典 unwraps it.

Two fixes found on the same walk apply to BOTH looks: entry notes and
category names were inserted unescaped (a note with `<b>` rendered bold on both
phones), and two strings still said ServiceNow — one in the confirm when
deleting a category. The login card had three more: 他/她 were white-on-white in
dark mode (inline light backgrounds — inline styles can't follow a theme, so
the tabs and options are classes now and `switchTab` toggles `.on`), the
spaced-out pair-code hint was cut off, and a phone that had never logged in
read 「继续 (…) →」 instead of 「登录」.

`tools/ui3d-test.js` covers the default, the 经典 switch, the sheet's stored
entry, the chip, rows, tilt, the room's taps, turning it off, reduced motion,
the login screens, and 360/390/820 in both themes. The other browser suites now
run in the new look by default; run them again with
`APP_URL=…/index.html?look=classic` — they must pass in both.

## 7.32 🎮 小游戏 — small, capped, and paid through the ledger

Added 2026-11-17, after a try-out page: 接零食 (the couple's own pet catches
treats for 20s) and 记忆翻牌 (six pairs from their own photos). Doors: a button
in 小窝's panel and one beside 播放回忆, both added from JS; styles are injected
(`mg-*`), so there is no index.html change and nothing for a stale page to miss.

- **Levels, asked for the same day** (「not so easy to finish」). 接零食 has no
  last level: each wants more treats in the same 15s, falls faster, and adds a
  hazard (⭐ = 3 from level 2, 💣 = one of three hearts from level 3); short of
  the target when time runs out, or out of hearts, ends the run. 翻牌 has four:
  6, 8, 10 pairs under a move limit, then the same 10 with fewer moves.
- **A game pays each person at most +3 a day**, by levels cleared (接零食
  1/3/5 → +1/+2/+3; 翻牌 1/2/3). A better run later the same day is paid the
  **difference**, so a weak first try does not use the day up; nothing cleared
  pays nothing. Leaving mid-run banks the levels already cleared (`g.bank`).
- **Records** (levels cleared, then count or moves) are per person
  (`mg_best_<game>_<who>`), and since 2026-11-25 follow the person to every
  phone through game-save 'play' (§7.34); the payout row's description carries
  the run, which is what the partner sees.
- **The payout is an ordinary entry** — `🎮 小游戏`, desc `接零食 · 接到 21 个`,
  sent through `Data.addEntry` like a check-in — so both phones see it, settle
  archives it, and "paid today" is **summed from the entries** (§4).
  A per-phone number (`mg_done_<game>_<who>_<date>`) is only the backstop for a
  month settled the same day, and is set *before* the request so a second
  finish in flight cannot pay twice.
- **The player is `_me()`** (§6), never the whose-points switch.
- There is no server rule behind the cap: any phone can already add any entry,
  and what keeps this honest is the same thing that keeps the rest honest — it
  shows in 本月记录 on both phones. Do not raise the payouts without adding one.
- 翻牌 uses `S.photos` as loaded (the once-per-session load, never a refetch —
  §5); fewer than six photos are topped up with pictures, and a photo whose
  signed URL has died falls back on **both** of its cards.
- The overlay is z-index 150: above 小窝 (125) and the 装扮 sheet (140) (§1.3).

- **A feature whose only door is two screens deep does not exist.** The day it
  shipped the user asked why they couldn't see it: the button was only inside
  小窝. Since §7.36 the doors are 首页's 今天 (a row until the day's first
  points) and the 小游戏 tile on 一起, one tap from any page.

`tools/games-test.js` plays both: the pet really catches what it is under, each
hazard, every level's shape, running out of time / hearts / moves, the payout
row, the top-up and the cap (also with the flag wiped), banking on close,
tomorrow pays again, photos / too few photos / dead photos, 360–820 both themes.

### 🧩 照片拼图 (2026-11-25)

Picked from the try-out page on 11-24 with 一起种花 and 关卡编辑. A sliding puzzle of one
of their own photos — `GAMES.puzzle`, so the list, the 今天 row, the +3 cap, the
payout row (`照片拼图 · 4×4 · 86 步 · 72 秒`) and the record sync (`mg_best_puzzle_*`,
Prog) all come from the existing machinery.

- **今日拼图 is the same photo on both phones**: picked by a hash of the date and the
  couple (`_puzzlePhoto`), so nobody has to choose and they can compare how they
  did. Tomorrow is another one.
- **3×3 / 4×4 / 5×5 pay +1 / +2 / +3** — the size is the "level" (`lv` 1–3), so a
  bigger one later the same day tops the day up and the same size again pays
  nothing more. The record is the biggest size solved, then the fewest moves.
- **The picture is cut as a centred square** whatever shape the photo is: each
  piece's `background-size/position` in px from the photo's natural size and the
  board's width (a ResizeObserver redoes it). No canvas, so a signed URL from
  Storage needs no CORS.
- **No photo, or one whose signed URL has died (4 h) → a drawn picture** of the two
  of them (`_puzzleDrawn`, canvas from the app's own SVGs), and the caption says
  how to get theirs in. Never a broken image.
- **Scrambled by legal moves from solved**, so every board can be solved; taps and
  the arrow keys slide the piece beside the gap. New pieces appear in place
  (`pz-instant`); only a move slides.
- **A solved 今日拼图 hangs in 我们的家** (`_puzzleHang`): the house save's `wall`,
  newest first, one per photo, six at most, written compare-and-set like every
  house write. The house's own `norm()` keeps fields it doesn't know, which is
  what lets the app add one without a function deploy.

### What a frame costs (2026-11-24)

Asked for: 「make it more smooth and good quality」. Measured with a CPU profile
at 4× slowdown, main thread busy, before → after: 接零食 44% → 15%, 翻牌 38% → 9%,
默契拍拍 39% → 10%, a game simply open 32% → 2%.

- **Everything behind a game holds still.** ~60 animations kept running under a
  full-screen game (the aurora, a conic ring repainting every frame, both
  portraits, 我们的时光 and 小窝 sliding nowhere off-screen). `_gameCover()` sets
  `html.game-cover` while a game is up (`.mg-root`, `.cg-home`, `.cg-stage`):
  everything else pauses at once and stops being drawn 0.3 s later, once the
  game has faded in. **A class, not `body:has(… :not([hidden]))`**: 一起回家
  writes `hidden` on its bubbles every frame, and a `:has()` that mentions
  `[hidden]` made Chrome restyle all ~3000 elements behind the game on every
  one of those frames — the first version made 一起回家 *slower* (style 66%).
  Anything that can open *over* a game (the toast, the 00:00 films, the 🎂 tab)
  is listed in `_GC_KEEP`, or it would open invisible — add new ones there.
  **Since 2026-12-06 the page behind is marked child by child** (`.game-under` on
  each of the body's children not in `_GC_KEEP`, and on any added while a game is
  up, by a MutationObserver); `html.game-cover` stays as the flag and for the
  body's own ::before/::after. A class on `<html>` restyled the whole document —
  the game's own elements too: opening 我们的家 restyled its ~1300 with the app's,
  a 70 ms frame at 4× CPU, gone from the long frames since.
- **No layout in the frame.** 接零食 read `clientWidth` and two
  `getBoundingClientRect`s every frame right after moving the pet by `left`, so
  the page was laid out 60 times a second (12% on its own). The field and the
  pet are measured by a `ResizeObserver`, the pet moves by `transform`, and the
  HUD writes text only when it changes.
- **Emoji are stamped, not typeset.** A colour emoji through `fillText` is one of
  the slowest things a canvas does; each treat and each 「+1」 is drawn once into
  a small canvas and `drawImage`d after that.
- **Looks:** 接零食 has a scene (sky, sun, clouds, hills; a night sky in dark
  mode), treats that sway with a shadow on the grass where they will land, a
  sparkle burst and a squash on a catch, a puff where a treat lands, a time bar,
  and 「连击 ×n」 — looks only, the scoring is untouched. 翻牌: a found pair
  bounces and a heart floats up; a wrong pair shakes. All off under reduced
  motion.

## 7.33 🤝 一起回家 and 默契拍拍 — two phones, one game

Added 2026-11-20 after a try-out page. 一起回家 is a co-op platformer — 50
levels in ten worlds (春/夏/秋/冬/游乐园/糖果/海底/沙漠/火山/夜) since 2026-11-24 — that only works if
the two of them help each other: stand on your partner's head, hold a button so
the other can pass, push a box that one person can't move, throw each other
with the seesaw, press two 同心锁 hearts at once, ride the wind or the Ferris
wheel, and both stomp the big cloud in the last level. 默契拍拍 is five rounds of tapping on the same
heartbeat. Both open from the 小游戏 list (first two cards) and from the home
card.

- **Everything lives in `coop.js`**, loaded by app.js the first time either
  game opens (`coop.js?v=APP_VERSION`), styles injected (`cg-` / `cgb-`). No
  index.html change, so a stale cached page can't miss it (§7.27). The overlay
  is z-index 150, the stage 160 (§1.3).
- **Three ways to play**: 🤝 each on their own phone (needs a login), 👫 two
  people on one phone (split controls), and 🙋 one person switching between
  the two characters. Demo mode has no partner, so 各用自己的手机 is off there.
- **The companion is the couple's own 小窝 pet** (or 宝宝), drawn from the
  app's own `petSvg()` picture and named with its name. No pet adopted, no
  companion, and the home screen says how to get one. Nobody else's pet ever
  appears.

### Two phones over the couple's live channel

The same private channel as the fireworks (§7.235), `couple:<match id>`;
`Live.want('coop', on)` keeps it open only while a game is on screen.

- **Each phone is in charge of its own character, and simulates the
  partner's** (since 2026-11-22). A phone sends what its player is *pressing*
  the moment it changes (`i`), with where they are; otherwise every 200 ms
  while moving and once a second standing still. The other phone runs the
  partner through the same `updatePlayer` with those buttons (`ghostStep`,
  `G.ghost = 1`: no sounds, no crumbs, no gifts, no falls — the owner's phone
  has those). Each message is carried forward by its own age (min-RTT/2 plus
  how late it was, to the last physics step) through the same physics, the
  ghost moves there, and its DRAWING glides (`vox/voy`) over 0.18–0.42 s —
  longer on a jittery line (`NET.jit`); a correction under 0.04 tiles is
  ignored.
  Measured (coop-net-test): drawn 165 / 305 / 691 ms behind before, ~10 / ~20
  / ~90 ms after (good / 4G / poor). Standing on the partner or on something
  moving sends `rx`, the offset on it, so a rider is drawn ON it.
- **A correction carries whoever stands on the thing corrected**
  (`carryRiders`). Only real movement carried a rider before, and the first
  message after the partner starts walking moves them a step or more at once:
  the one on their head was left in mid-air every time (found by the 4G
  carry check). Boxes the host corrects carry their riders the same way.
- **Messages cost money.** Supabase bills a broadcast once sent and once per
  receiver, the Free plan has 2 M a month and 100 a second, and going over can
  restrict the whole project (402s), not just the game. Two phones in a level
  went from 25.9 + 16.8 to ~8 + 6 messages a second — ~100 k billed per hour of
  play. coop-net-test fails above 12 a second per phone; don't loosen it
  without doing that sum again. The host's world rides on its own position
  messages (`w`) instead of a stream of its own.
- **The guest simulates boxes and enemies too**; the host's world (every
  0.3 s while something moves, 0.12 s in the boss level, at once when hearts,
  stars or the level's fate change) corrects them gently. The host's door also
  wants the partner's own last report (`repX`), so a prediction that runs a
  step past where they stopped can't end the level.
- **The phone that picked the level (the host) runs the world**: enemies,
  boxes, the big cloud, hearts, stars and the door — 10 times a second. The
  other phone asks for anything that changes the world (a heart taken, a stomp,
  a hit on the cloud) and the host answers for both. CS wins a tie.
- **One-off events are numbered and resent until confirmed** (`q`, acked by
  `ak` in the other phone's position messages), applied once and in order.
  The level start (`go`) and 重来/下一关 (`rq`) are resent until answered. The
  win and the fail also ride the world update (`gs`). A socket that drops for
  a few seconds therefore loses nothing; before this, a lost 「win」 left one
  phone playing a level that was over.
- **Saying hello twice.** A phone says 「I'm here」 the moment it opens — before
  its channel has joined, so that one is lost and the partner appeared only at the
  next tick, 1.5 s later. It now says it again every 200 ms until the channel can
  hear it (2026-11-25).
- **Never trust the wire** (§7.235): a message for another level or round
  (`NET.n`) is dropped, and the same login on another device (`who`) is not
  the partner. A phone on another message version (`NET_V`) is told to
  reopen the app instead of half-working.
- 默契拍拍 lines the clocks up first (round trips; the shortest one wins), then
  each phone sends how far its tap was from the beat, so both phones judge the
  same taps and give the same verdict.

### What a bad network turned up (`tools/coop-net-test.js`)

The first two-phone test ran on a good connection and passed; a simulated
phone network (delay, jitter, stalls, dropped sockets, a locked screen) found
all of this:

- **On a jittery connection the partner stuttered**: 70% of frames even, 367 ms
  freezes. A fixed 110 ms delay was smaller than the jitter, and the clock
  estimate lurched whenever a fast message arrived. With the adaptive delay it
  is 90–100% even and freezes under 50 ms.
- **Locking the phone desynced the game.** `Live` closed the socket on
  `visibilitychange` before the game's own listener sent its 「暂停」, so one
  phone paused and the other played on alone. The close now waits 400 ms.
- **After a phone call both phones said the other had left.** The silence
  timer kept counting through the pause, so the moment 继续 was tapped each saw
  25 s of silence. `begin()` restarts it.
- **A resent heart was counted twice** on the guest (it arrived after a world
  update that already had it). The host owns 💗 and ❤; the guest predicts its
  own pickups and hits and otherwise takes the host's number.
- **A partner who came back after being given up on played on alone.** A
  phone now answers a message for a level it has left with `bye`.
- **Who won a simultaneous pick depended on timing** (it asked whether the
  countdown was already showing). CS's pick wins, always.
- **The same login on an iPad counted as the partner**, so a lone phone could
  start a level nobody else was in.
- **默契拍拍 could give two verdicts.** A tap that arrived late was 「没拍到」 on
  one phone and points on the other. Each phone now sends its whole tap list
  for the round a few times a second, and a beat is judged only when the
  partner's list covers it (or after 10 s).
- **Tokens:** the channel is handed a fresh token (`access_token`) before the
  old one expires, so an hour-long game doesn't go quiet for a few seconds.

### Levels, each with its own puzzles (30 in six worlds on 2026-11-22; 50 in ten worlds since 2026-11-24)

(The count below is the one of that day; 自由选关 has 50 levels in 10 worlds now: see the world list above.)

Reported: some levels felt duplicated — they were. 20 levels were stitched from
~40 pieces and the puzzle pieces came back again and again (the stack wall in
4 levels, the relay in 5, the bridge in 5, the lift ending every summer level).
Now 30 levels in six worlds, **no puzzle piece used twice** (plain platforming
pieces may appear in two worlds), and new two-person mechanics:

| | piece chars | what it is |
|---|---|---|
| 同心锁 | `q` | all of a piece's heart plates down at the same moment → its gates/bridges open for good (`G.latch`, event `latch`) |
| 风扇 | `f` | a vent; an updraft up to 8 tiles while that piece's button is held (always, with no button). Not solid: you fall through a fan that is off |
| 传送带 | `<` `>` | carries whoever stands on it 2.6 tiles/s |
| 传送门 | `P` `R` | the two blue (P) / purple (R) portals of a piece are twins; powered by its button if it has one |
| 摩天轮 | `O` | four cabins on a rim; on the world clock, or turning only while its piece's button is held (angle in the host's world, `wa`) |
| 夜里的灯 | `l`, `dark: true` | darkness except round the two of you, the pet, lit lanterns, stars and the house |
| 暴风雨 | `chase: {x0, start, speed}` | a storm wall on the world clock; touching it costs a heart and shoves you on |

Only **ordinary** buttons power fans, portals and wheels — a 同心锁 heart that you
need a fan to reach would otherwise never start the fan. Your pet repeats the
current piece's sign after 25 s without progress (not while you stand at it).
Saves moved to `cg_save2_*` (records start fresh, what was unlocked stays) and
payouts to keys `M1…M30` (new levels pay their first clear once). Since
2026-11-24 records are `cg_save3_*`, keyed by level id (below).

What playing all 30 with the bot found — each a thing a person would hit too:
- **A spring's launch was cut in half by a jump pressed just after it** (the
  ground's grace time was still running). A spring now uses it up. And walking
  onto a spring bounces you; before, you had to jump onto it.
- **A lift's button sat on the path to the lift**: walking over it raised the
  lift a little, the next step missed it, and the shaft had no bottom. Shafts
  have floors now and the button is off the path.
- **Coming back after a fall put you on your partner's head**, and a carrier
  can't jump — in 一个人玩 the next gap killed both, again and again. You come
  back beside them when there is ground.
- **Taking off from ice**, landing on 3 tiles of ice at a run (you slide ~9
  tiles), a portal that came out over thin air, an updraft one tile short of
  its wall, a two-tile island after a moving raft, a pit right where the last
  piece's exit lands: all redrawn.

`tools/coop-bot.js` has a script for every puzzle piece (`rideWind`,
`rideWheel`, `pushBox`, `seesawThrow` are the shared moves) and the general
runner for the rest; it finishes all 50 in both one-phone modes, and all but
the boss with real damage (the boss rains on a bot that never dodges). The live test checks
every new piece across two phones.

### Stars anyone can reach, 糖果 and 海底, a game that looks and sounds alive (2026-11-24)

Reported: 「some star very hard to take and can't take even both jump」. Measured
with `tools/coop-stars-test.js`: **seven stars hung 9–10 tiles up where nothing
reaches** (a stack from the floor tops out at 5.4 tiles, a spring at 8.1) and
**five more needed a perfect jump**. Stars were typed into a piece's rows by
hand and no test ever asked whether anyone could get there — the bot's job is
to finish a level, not to collect it. Eleven were moved, one more in the new
worlds.

- **The oracle plays it, it doesn't measure it.** In the page, with the real
  physics, for every star and 💗: a jump from every ledge within 5 tiles, from
  the partner's head (every pair that can stand there), springs, updrafts,
  rafts and wheel cabins, a lift held up — first as the level is, then with the
  partner holding every button (`G.forceChan`). **Comfortable = still taken
  with a jump 10% weaker** than the strongest, because a thumb on glass is not
  frame-perfect. It fails on any star that is unreachable or only perfect, and
  on any heart that is unreachable. Every new star goes through it.
- **糖果乐园 and 海底世界**, 5 levels each, 23 new pieces (11 puzzles, nothing
  reused); 夜 moved to world 8. 海底 floats: gravity ×0.6, jump ×0.85, falling
  ×0.6 (`WK()`), so a jump reaches 5.1 tiles instead of 4.2 and a stack 6.3.
  A jump in the water takes longer to top out — let go after 0.375 s and you
  jump short; the bot holds it 0.67 s there, and so does the oracle.
- **Levels have ids** (`M1…M40`), and records (`cg_save3_*`) and payouts are
  keyed by id, never by position, so a world can go in between: 糖果/海底 went
  before 夜, whose levels kept `M26…M30`. `cg_save2` is migrated (position k →
  `M(k+1)`). Positions moved, so `NET_V` is 4: a phone on the old version is
  told to reopen rather than start a different level.
- **Graphics:** every world has its own far scene (a windmill, mountains and a
  cabin, a candy castle, a shipwreck under light shafts, a night town…), hills
  that fade far → near, ground tiles in three variants with grass tufts, sun
  rays, a soft vignette, dust when running. Taking a star bursts sparkles and a
  ring and says 「⭐ n/3」, on both phones.
- **Music:** each world plays its own short tune, written by code — key, tempo,
  chords and a seeded melody (`SONGS`), nothing downloaded — scheduled ahead on
  the audio clock, quiet under the sounds, and only while playing: a pause, the
  result card or a hidden phone is silence, and 🔇 silences it. Checked by
  counting what is played: ~20 notes per 3 s in each world, 0 paused or closed.

What the bot found in the new levels: a button at the end of a conveyor (you
stand on it and are carried off it — moved a tile off the belt); the door's
heart past an always-on updraft (going to it lifted you away — moved to the
near side); a portal pillar that left a 1-tile pocket between it and the wall.

### 沙漠 and 火山, and drawing it on a phone's CPU (2026-11-24)

**Two worlds, ten levels (`M41…M50`), 22 pieces, nothing reused**, before 夜,
which stays the finale (its levels keep `M26…M30`; `NET_V` is 5). New things to
do together:

| | piece chars | what it is |
|---|---|---|
| 大炮 | `A` (fires right) `L` (left), `cannon: {vx, vy}` | stand in it while the button in its piece is held (or step in while it is) → fired. Each phone fires its own player; the partner's copy is fired by the same rule. The shot keeps its speed while you hold *forward* (`launch.keep`, sent as `p[9]`) — only steering back cancels it, unlike a seesaw throw |
| 流沙 | `z` | walk at 42%, jump 62% as hard (1.6 tiles): a 2-tile step traps you alone, your partner's head gets you out. You sink in, drawn only (`an.sink`) |
| 喷火口 | `v`, `jets: [phases]` | ground that flares on the world clock (1.0 s on in 2.6, sparks 0.45 s before); in a piece every other vent is half a cycle behind unless it lists phases. A held button in its piece puts it out; so does a box sitting on it (`jetState`) |
| 熔岩 / 热气 | world `volcano` | lava under every pit (still a fall); fans are hot-air vents |

- **Keep everything that needs both of you within ~13 tiles.** On one phone the
  two share a screen and `keepTogether` holds them one screen apart:
  `viewW / ZMIN − 2.5`, which is **15.2 tiles on a phone held upright**. The
  first drafts put a cannon's two buttons 16–21 tiles apart, and the bot could
  never press the far one; a crumbling piece 22 tiles wide left whoever waited
  for it to grow back more than a screen behind.
- **The far layers are drawn on their own canvas.** On a CPU-drawn canvas
  (Chrome with `--disable-accelerated-2d-canvas`, the nearest thing to how
  Safari fills shapes) every level ran **20–34 fps at 4× slowdown**; switching
  layers off one at a time showed the sky's gradient, the sun's rays and the
  hill band costing the most. The sky, sun, clouds, far scene, hills and the
  middle row of trees now go on `.cg-back`, a second canvas behind the game at a
  quarter of the pixels (`BACK_DPR`), with the sky's gradient as its CSS
  background; the vignette is a CSS layer (`.cg-vig`); a night level's darkness
  is drawn at 1/16 of the pixels on `.cg-dark` and the GPU stretches it. All
  levels **56–60 fps** on the same test. Fireflies punch little holes in the
  dark so they still glow, and once you are both home the lights come on.
- **The landmarks were almost never on screen.** Each world's far landmark (the
  windmill, the lighthouse, the barn, the cabin, the castle, the shipwreck) sat
  20–30 tiles in — off the right edge of an upright phone, 11 tiles across,
  until the last seconds of a level. They start 5–8 tiles in now.
- **The fireflies fell like snow.** `ambTick` chose the motion by the world's
  name (`'night'`) where it meant the particle (`'firefly'`); the autumn leaves'
  drift and the slower snow never applied either. It reads `world.amb` now.
- **"New" labels are keyed by level id** (`NEW_IN.M41`): by position, every
  world that goes in moves 夜's labels onto the wrong levels.
- **A level's random seed is its position**, so moving 夜 changed its clouds'
  timing: a piece ended with YY on CS's head and the seesaw after it (the one
  carrying can't jump) never started. The bot now steps off its partner's head
  before every piece.

### ♾️ 一直走下去 — the endless road (2026-11-26)

Asked for on 11-24: 「make it more longer and more challenge … make sure is not short game … new for play」. A
card above the worlds (`endlessCard`), 出发 / 一起出发. A run is one 段 after another, each in a different world
(all ten, shuffled per run — a run kept to the worlds you had reached was 春 段 after 段 on a new phone);
the record (段 walked, then 💗) syncs per person through `Prog` (`coop.endless`, the farther run wins).

- **A 段** (`endlessSpec(run)`, `run = { rs, d, hp, he, t, ws }`): made stretches (`g<seed>_<1-5><r><l>`, built
  by `genRows`, cached in `CHUNKS` while in use) between that world's own puzzle pieces (`POOL`, from its levels;
  never the boss or the storm level's run pieces), a flag after each puzzle. 段 1 one puzzle, 段 2–3 two, then
  three. Every 4th 段 is a storm run (`chase`, 1.5 + 0.05·段 tiles/s, ≤ 2.4) with no puzzles; the night world is
  dark from 段 5; difficulty 1 + (段−1)/2 (≤ 5) and walker speed (`rank`) grow with it.
- **Hearts carry over**: +1 for each 段 walked (≤ 5), lost hearts stay lost; 这一段重来 / 回到旗子 keep the
  hearts as they are, so a restart is not a refill. The run ends when they are gone (`endlessOver`). A 段 walked
  shows what comes next and goes on by itself after 4 s (the host's phone on two phones); 歇一歇 ends the run.
- **Points**: the first run to get 3 / 6 / 10 段 far pays +1 each (`E3`/`E6`/`E10` beside the level keys), inside the
  day's +3. No server rule (§7.32's warning stands).
- **A made stretch is fair by construction** (`tools/coop-endless-test.js` §1 checks 4000 of them): gaps 2–4, a plank
  pit ≤ 7 with one 3-tile plank, a raft pit of 9 with the raft ≥ 6 tiles from any other gap; three tiles of runway
  before every pit and two to land; nothing within 4 tiles after spikes; steps up ≤ 3; it starts and ends on the
  usual ground (5 tiles at the end). What the bot found on the way, each a thing people would hit too:
  - spikes right before a gap (the jump over them came down in the gap), a 2-tile ledge straight before a pit, two
    2-tile planks over a wide pit (stopping dead on a plank and jumping again);
  - **springs**: walking onto one throws you ~8 tiles up and 8 on — a coin toss before a gap, and under the sea
    13 tiles, off the screen. Made stretches have none;
  - **walkers left their stretch**: an alarm clock hopped after the two of you into a cannon puzzle and knocked CS
    out of the barrel. A made stretch's walkers carry `bx0/bx1` and turn at its edges; the hand-made pieces are
    unchanged;
  - storm stretches with chestnuts and wide spikes cost a never-dodging bot 4 of 8 runs; they now have only
    stompable walkers and spikes ≤ 2 (20/24 with real hits).
- **Two phones**: the host runs the run; `go` carries `lv: -1` and `e` (the numbers and the piece list, NET_V 6);
  the guest builds exactly that (`endlessFromWire` drops an unknown piece, a bad number, a seq not starting at
  `start`). The next 段 / another run / this 段 again are `rq` kinds `next` / `new` / `re` / `cp`; `next` advances
  once per 段 (`segDone`: the host's countdown and the partner's tap can both ask). Stopping on either phone is
  the `over` event.

### 🛠️ 关卡编辑 — levels you make for each other (2026-11-26)

Picked from the try-out on 11-24. A card on 一起回家's screen (`levelsCard`): 新关卡, your levels (改 / 送出 or 玩) and
「…做给你的关」 (玩). The editor (`.cg-ed`, z 155 — and listed in app.js's game-cover `_GC_KEEP`, or it opens
invisible) edits the MIDDLE of a level on a 13-row grid, 16–80 squares (`ED_W0` 40); the start and the house stay at
the two ends (`seq: ['start', 'u~<hash>', 'goal']`, `stars: [1]`, built as level −2 from `G.uspec`).

- **Tools** (`TOOLS`): ground fills from the square down (tap its top to shave one off), blocks, planks, ice, clouds,
  spikes, gifts, hearts, ≤ 3 stars, springs, walkers, buttons with doors and bridges (one button powers the whole
  made part — it is one piece), flags, a 3-wide raft, a 2×2 box (tap the square it stands ON; nothing can be put
  inside it), the eraser. ↩ undo (40), ＋/－ 8 squares, a name (12) and a look (any world). A tap paints; on a
  laptop the mouse can drag-paint; a finger dragging scrolls the grid.
- **Sendable only as cleared**: `v` is the hash of the version cleared in 试玩 (`levelOk`: `v === hash(r)`), so a
  change makes it a draft until cleared again, undo brings the cleared one back, and a sent level that is changed
  and cleared again goes out as the new one. 试玩 is always on this phone (`G.modeEd` keeps 各用自己的手机 for after).
- **Stored as runs** (`encRows`: `12.3#`, rows joined by `|`, ≤ 1400 characters; `decRows` refuses a run longer
  than 80 rather than cutting it) in your own progress save: `play.lv` (≤ 6), `play.lvdel` (deleted ids, so another
  phone does not bring one back), `play.pl` (how you did on your partner's: the faster time, every star). `Prog`
  merges them; your partner's phone reads your slot (`api.partnerPlay`) and lists only levels sent AND still
  cleared. No points: a level you make yourself is nothing to farm.
- **Two phones**: `go` carries `lv: -2` and `u` (the level itself, NET_V 7); the guest builds exactly that
  (`customFromWire` drops rows that are not a level). Each phone records its own result unless the level is its own.
- Found building it: **the progress sync sent `coop: null`** for anyone who had never cleared a 一起回家 level, the
  server's shape check refused the whole write, and their mini-game records had never been saved either.

### The 3D look (2026-11-28)

Asked for: 「一起回家 improve the game quality and make it more 3D and real」. Lit from the upper RIGHT —
where every world's sun is (the first pass lit from the left, against the sun on screen).

- **Solid tiles are blocks seen a little from above.** A tile picture is `TOPF` (0.24) of a tile taller
  than its cell and reaches up into the cell above: a lit top face you stand IN (feet in the middle of it,
  not on its back edge), a lip, a front face that darkens with how deep the cliff goes (mask bits 5–6:
  solid tiles above, 0–3), strata, grain, stones with their own light and shadow, bevelled sides (lit
  right, shaded left), a soft shadow under the lip; world by world on the top: flowers, sand ripples and
  shells, fallen leaves, snow with icicles, frosting that drips, sprinkles, cooled lava with hot seams.
  Planks have a top, a grained front, nails and a shadow; blocks and gift boxes are bevelled cubes.
- **Two passes:** the solid tiles (`PASS1`) first, then what sits on them (buttons, spikes, gates,
  plates…), so a top face never covers a button. A top face is drawn only where nothing solid is on it.
- **The background:** the tree row and the clouds are pictures drawn once per world (`sceneSprite`,
  capped): crowns of leaf clumps under one light, pines with snow on every tier, palms, saguaros,
  lollipops, lit houses at night; clouds lit on top, the sky's shade below. The hills have a sunlit ridge
  and a nearer, darker row in front. The corals (they sway) and the volcano's spires (their seams glow)
  stay drawn live.
- **Shadows:** `castShadow` puts a soft shadow straight down on whatever is solid under a character, the
  pet, a monster, an item — smaller and fainter the higher it is — so a jump reads in depth.
- **The two of you:** light from above and soft shade below are baked into the cached body pictures,
  symmetric, so facing left is lit the same.
- **Cost:** everything new is a cached picture or the same paths as before; the smoothness suite's
  一起回家 scenes run 62–63 fps at 4× CPU, and opening 一起回家 has the same worst frame as before (67 ms
  median of five, old and new).

Found on the way: **a function declaration with a name already used elsewhere replaces the other one
silently** — the colour helper was called `tone`, which is also the sound effects' oscillator, so the
sound effects were handed colour strings (non-finite `setValueAtTime`), only when a level drew. It is
`tint3`. And `-1 % 3` is `-1`: the tree row's index runs negative left of the start, which asked the
palette for a colour that is not there.

### 📖 故事模式 · 🗺️ 自由选关 · ♾️ 一直走下去 2.0 — update 1 of 3 (2026-11-27)

Asked for: 「make more level and more creative level … more longer with story mode … one module is story mode with long
story and level, one is current 一直走下去 and see what can improve, one is normal can select different theme or
level」. A plan page with the story options was approved (story **A 找回我们的相册**, in **three updates**: chapters
1–3 now, 4–6 next, 7–10 and the ending last). The start screen is now those three ways to play (`screen`: `home` ·
`story` · `free`); a level closed from one goes back to it. The 怎么玩 card stays on top.

- **The story:** the grumpy cloud 闷闷 blows the couple's photo album apart into the ten worlds. Ten chapters, one per
  world, each a comic (`SCENES.o<c>`), four new levels and an ending (`SCENES.c<c>`) whose last panel is **one of the
  couple's own photos from 我们的时光** (`API.photos()`, in date order, chapter k → the k-th) with its date — read at
  runtime only, never written into this public repo. No photos, or a link that has died → a drawing of the two of
  them in that world, never a broken image. The prologue (`pro`) plays once before chapter 1. Comics use the game's
  own CS/YY drawings (`fullSvg`), the couple's own pet (`api.pet.svg`, sized by its own viewBox: squeezing its tall
  120×176 box into a square made it doll-sized) and their names (`named()`, `{PET}`); 继续 / a tap goes on, 跳过 and
  Esc skip. A comic's overlay is `.cg-sc`, z 170 — **listed in app.js's game-cover `_GC_KEEP`**, or it opens invisible
  (the first one did).
- **Story levels have their own indices, `SI + k` (SI = 1000)**, so the 50, their unlocking (`save.unlocked`), their
  order and `NEW_IN` are untouched; `specOf`/`isStory`/`storyNext` handle them, records and payouts key on their ids
  (`S1…S12`). **`rank` (walker speed) comes from the chapter** (c·5 + n): it is a level's index for the 50, and 1000+
  sent the puffballs across at 31 tiles a second. The story's pieces are added to `CHUNKS` after the loop that pads and
  ids the 50's — so they run the same preparing themselves (without it every story level had no width and both of you
  fell through the floor at the start).
- **Unlocking:** a chapter's levels one after another; a chapter when the one before is done (`chDone`: every level
  has a record); on two phones everything released is open. The story screen opens on **the first open chapter not yet
  finished** — the furthest open one put a new couple on two phones straight into chapter 3. `save.seen` keeps the
  comics seen; Prog's merge **unions** it (the coop merge spreads one phone's save over the other's, which would have
  dropped the other phone's flags).
- **New things to do together** (tiles/markers in the pieces):

| | chars | what it is |
|---|---|---|
| 钥匙和锁 | `e` `g` keys, `F` `J` locks | `e` only CS can carry, `g` only YY; a lock is every touching lock tile of its colour and opens at a touch of the right key (the key is used up). A key carried into a fall goes home (`dropKey`). A checkpoint keeps opened locks (`snap.opened`; a carried, unused key goes back) |
| 气球 | `m` | touch it to take hold; it lifts you (4.4 tiles/s, 3.0 with your partner on your head) for 5.5 s, stops under the sky; jump lets go; it floats back 1.6 s later; spikes overhead pop it |
| 涨潮 | `spec.tide: { lo, hi, period }` | the sea rises and falls on the shared world clock **over the whole level** (a tide in one piece ended in a wall of water in mid-air); in it, sea physics, and **holding jump swims you up — from the seabed too** (it first needed you already afloat) |
| 计时门 | `r` | a clock button: its piece's gates, bridges and fans stay on 5 s after it is let go; a little clock over the gate shows what is left. The presser's phone sends the time (`tmr`) |
| 一起抬 | `t` frame, `U` stand | it goes up onto both heads when you **both stand still under it a moment** (0.35 s — walking past it together picked it up, and then nobody could jump: found next to a stacking puzzle), rides between you (no jumping while carrying), falls if you part, and on its stand opens the piece's gates (`latch`). On two phones the host decides those moments (`fr`) |

- **What building it turned up, besides the above:** a ledge 2 tiles past an updraft's edge is out of reach (the wind
  holds you just under its top, so wind ledges sit one row lower and right beside it); a clock button must stand on
  solid ground (on a fan you fall through it); keys at first were a few pixels of gold — now twice the size with a glow
  in their owner's colour. The bot stops a hair short of a lock: it walks *into* it (`toLock`), as a person does.
- **Points unchanged:** a story level's first clear pays +1 like any level (inside the day's +3); no server rule, so
  §7.32's warning stands.

**一直走下去 2.0** (`blessOffer`, `applyBless`, `roadEvent`, `campRun`, `dailyRun`):
- **A blessing after each 段**, one of three — 💗 a heart now, 🪽 wings / 🫧 a bubble for the next 段, ⏱️ the storm
  slower for the run (×0.85 each), 🧲 hearts near you drift over. The three come from the run's numbers (the same on
  both phones); **on two phones CS chooses after the odd 段, YY after the even ones** (the other phone shows who is
  choosing; nobody in 14 s → the host takes the first). The choice is an event (`bless`); 继续走 waits for it.
- **A camp every 5 段:** a heart more, and the run is kept (`cg_camp_<me>`, the state to go on from); the card offers
  「⛺ 从第 N 段接着走」.
- **Events from 段 3** (never on a storm run), from their own numbers so the road itself is unchanged: 💗 a rain of
  hearts over the made stretches, 🌙 moonlight (`MOON`: ~4.9-tile jumps, a gentle fall), 🌫️ fog (the night's dark by
  day). The bot holds floaty jumps longer and aims every jump at a landing under the sea and by moonlight — holding
  forward through a moonlit hop up a step carried it 7 tiles into a gap.
- **📅 今日之路:** one road a day (its seed from the date), the same for both of you and every try; `save.day` keeps
  the day's farthest walk (Prog: the same day → the farther, a newer day replaces).
- On the wire the run carries its blessings, the next 段's gift, the day and the event (`bl`, `nx`, `dy`, `ev`);
  `NET_V` is 8.

**自由选关:** ten world cards (stars, cleared, a bar), a world's levels, 🎲 a random level you have opened, ⭐ the
levels short of stars, the story's levels you have played (straight in, no comic) and 🛠️ 关卡编辑.

**Found by the full run, after everything else passed:**
- **「…也在这里」 was only on the start screen**, so on 自由选关 or the chapter map a two-phone player picked a level
  without knowing whether the partner was there (two live suites failed on it). It is under the title row of all three
  screens now (`peerHtml`), and hearing the partner repaints that line in place (`paintPeer`) instead of redrawing the
  screen under a finger that is choosing a level.
- **The end-of-段 card scrolled on a 360 phone** once the blessings were in it. The short-screen rules sat in a media
  query *before* the panel's own rules at the same specificity, so they lost without a sound; the card is tagged
  (`showPanel(html, onClick, 'cg-seg-card')`) and its rules carry `.cg-veil`. Upright it fits at 360×740, on its side
  at 844×390 (the three numbers go, the hearts line stays).

**In the tests:** `CoopGames.test.ui(screen, world)` moves between the screens; the two-phone and
frame-rate suites pick the 50 through 自由选关 now (their old `.cg-worlds` tabs are gone).

### 📖 故事 · 第 4–6 章 — update 2 of 3 (2026-11-28)

Asked for: 「add more 关卡」, then 「continue」 — the next three chapters of the approved story (A 找回我们的相册): 冬
「冻住的笑脸」, 游乐园 「拍照亭」, 糖果 「甜甜的陷阱」, four levels each (`S13…S24`), their comics (`o3…c5`, each ending
on the couple's 4th / 5th / 6th photo) and three new things to do together. `NET_V` is 9: a phone on 8 would be sent
a level it doesn't have.

| | chars | what it is |
|---|---|---|
| 小火炉 / 冰墙 | `s` stove, `W` ice | the stove is a **key of nobody's colour** (`type: 'key', col: 2`), so pick-up, carrying, the fall sending it home and the `item` / `unlock` / `keyback` events are the keys' own. Its "lock" is `T_ICEW`: a touch melts every touching ice tile and **the stove is not used up**. Carrying it, you jump 1.6 tiles (`STOVE_JUMP`, quicksand's number): a 2-high step needs the partner's head. **A flag keeps it** (`flagOn` parks it, `it.parked`, drawn by the flag): what comes after a flag brings its own stove, so a segment is its own puzzle. Picked up on both phones at once, CS keeps it |
| 镜子屋 | `w` camera (`cam: 'u'…` per piece), `/` and `x` mirrors, `@` the booth (two tiles tall) | in a piece with a camera, **its k-th button in reading order turns its k-th mirror** (a mirror past the last button is fixed); ring and button wear the same colour (`MIR_HUE`). The beam (`traceBeam`) turns at mirrors and stops at anything solid; reaching the booth is the **latch** (`latchOn`, the 同心锁 event), so the gates open for good and a bridge stays. **There, the buttons don't open the gates themselves** (`mirCh`) — otherwise standing on one would skip the puzzle. A clock button keeps its mirror turned for `TIMER_S` |
| 糖浆 | `y` | landing on it holds you (`p.stuck`): no walking, no jumping, no wind, no balloon. **Alone**: `WIG_N` (5) taps of jump → a small hop out (`POP_SELF`, 2.1 tiles). **Beside your partner** (`touching`: side by side, not on the head): one press pops **both** of you, higher (`POP_PULL`, 3.8 tiles) — the tall syrup steps need that. The rise is a spring's (`springy`), so not holding jump doesn't cut it short. Your own phone decides your state and says so (`stk`: stuck / popped, where you are); hearing a partner's pop beside you while stuck, you pop too |

- **A touch must not pop anyone.** The first rule freed a stuck player the moment the partner touched them. Then the
  partner could never climb onto a stuck partner's head (walking up to them popped them) — and the bot found it before
  any level did. The pop is the stuck one's press.
- **Pops are judged by height, not distance.** Horizontal reach depends on the take-off spot and how soon you steer;
  height doesn't. Every syrup puzzle is "3 tiles up" (the hop can't, the pop together can). And the syrup always runs
  **right up to the wall**: the first island had a two-tile gap before its ledge, and a pop from the island's middle
  came down in it.
- **A rising lift can't be boarded.** 冰梯 first had a clock button beside a lift: whoever pressed it then walked into
  the empty shaft. It became a clock *bridge* the stove can't jump (5 wide; carrying the stove you clear ~4.3).
- **Shelves, not pillars.** A 5-high block in the path splits you for good once one of you is on top; the plates up
  high sit on shelves you can walk under.
- **The wire tests were sending an old version.** coop-story-live-test sent `v: 8` and coop-editor-live-test `v: 7`, so
  the other phone dropped the junk for its version and its content was never tested. They send `NET_V` now.
- **One phone, two people (`solo`) lets go 3 tiles apart.** Popping out of syrup, one lands on the ledge and the other
  drops back — the bot (like a person) then switches to the one who is out, goes back, and takes hands again
  (`syrupOut` in coop-bot.js). On two phones (and `duo`) it is two people side by side with one input each.

`tools/coop-story-test.js` §9 checks each one on its own (who may carry the stove, the jump with it, the melt, the flag,
a restart there; the beam on and off, one button of two, the gate staying open; stuck, the five taps, a partner beside
you and on your head doing nothing, the pop together and its height); §3 plays all 24; `coop-story-live-test.js` §6–8
does the stove, the photo and the syrup across two phones on the live backend; the stars oracle covers the 24.

### Levels retuned, 难度 and 「我来带路」 (2026-12-23, spec `.claude/team/review/spec-levels.md`)

Asked for: 「improve … the game level」. The PM's difficulty map found 夜 (the finale, M26–M30) used three two-person
mechanics against 火山's six, while punishing more (M26–M28: 84–92 tiles, no flag); and M26 still said 「新：跷跷板」,
though the seesaw is first met at M38 since 糖果/海底 went in before 夜.

- **Flags** after the 2nd piece in M26, M27, M32 and M36 (`cp`, whose `*` is a heart there). **A flag shifts `stars`**:
  they index chunks in `seq`, so each changed level's `stars` was renumbered to keep the same 3 stars in the same order
  (M26 `[1, 2, 4]`). The star items are numbered in reading order of the star pieces, which did not move: saved `sm`
  still means the same stars.
- **Two new night pieces**: `N_cannon` (M29, after its flag): an 8-tile pit in the dark that only the cannon crosses
  (vx 12, vy 26 lands ~11.6 on, at the far lantern the first one over lights); the near button is a tile clear of the
  cannon, because whoever stood on a button right beside it was fired too when the far one was pressed (the bot found
  it). `N_fire` (M30, before the flag and the boss): two vents (`jets: [0, 0.5]`) under a 5-high ledge; the box pushed
  onto them puts them out and is the step up; two blocks over cols 8–9 stop a stack beside the vents reaching the ledge.
  Both stay out of the endless road (`NOT_ENDLESS`), so its seeds give the same roads; 两年的路 is untouched.
- **The 50 seeds are positions** and the boss's clock runs from the level's start, so a new piece before the boss moved
  the moment the bot arrives: its stack was knocked off by the rain round after round. The bot now waits out from under
  the rain until the cloud is about to come down, and steps out from under a falling drop (`coop-bot.js` boss). The
  stars oracle had the same blind spot: the cloud is part of the way to the boss's two stars, and it was wherever the
  level's clock had put it, so one star turned "perfect only". Each try now starts the cloud at the far end of its run
  and again down beside the star (`coop-stars-test.js`); v-118 and this build give the same answers that way.
- **难度** (`diff` 1–3 per level in LEVELS, the PM's table) on every card of 自由选关: ● 轻松 / ●● 普通 / ●●● 挑战 on
  the star row — dots and a word, never colour alone, one line, the card no taller at 320.
- **「我来带路」** (`guide*`): GUIDE_AFTER (3) hearts lost on one piece → the pet's bubble (`.cg-guide`, z 4, 44 px
  buttons; below the `.cg-net` banner when that shows) offers 好呀 / 不用. A heart counts on the piece it was lost on:
  `loseHp(fromNet, at)` gets the x of the one who fell or was hit (the guest's `hit` event carries it as `x`), so when one
  waits behind and the other keeps falling further on, the help is for the piece ahead. Hearts are counted per piece
  (`G.gd.by`) and survive a restart of the same level; if the 3rd was the last heart, the offer comes on the next try as
  soon as one of you is back at that piece (`G.gd.pend`; the boss waits for a heart lost there). The spot (`guideSpot`:
  the lowest floor two columns wide — ground, block or **ice** — with two clear rows, so never on a ceiling) is worked out
  before offering: no spot, no offer. 好呀 takes whoever is behind the spot there (one already further on stays: never
  taken backwards; nobody behind → 「看，你们已经走过来了」 and nothing withheld — only on the phone that decides: on two
  phones the guest always applies the host's 「go」, even if its own player already walked past, so both know the try was
  helped), keeps what you carry (a key, the stove; a held one's home moves to the spot), lets balloons go, and brings an
  unheld key or stove left behind to the spot when a lock of its kind waits ahead before any unused one of its kind
  (S13's stove; S1's Q1_high has its own key). Each heart lost keeps its own place (`G.gdAt` is a list). The respawn point
  moves there. On the boss it fills the hearts instead, once a try (not a skip). Never on the endless road or a made
  level. 不用: again only after 3 more. Fixes from the reviews of 2026-12-23/24 (M1 ice, S1 one hanging back, N1 carried
  things, N2 the banner, N3 the last heart; 24 Dec: M1 the lagging guest, N-a/N-b keys, N-c hearts):
  `tools/coop-levels-test.js` §6c and §6d.
  **The star rule is one constant, `GUIDED_CLEAR_COUNTS`** (false = the PM's pick while the owner decides): a helped
  clear pays its 🪙 and opens the next level, but no ★, no 最快, no first-clear +1 (those wait for a clear of your own);
  a story level passed with help opens the next on this phone (`passed()`), its chapter's photo still waits (`chDone`).
  A flag's snapshot keeps `gd`, so a restart from a flag reached after the help is still helped.
- **Two phones**: the host decides and applies; the offer, the guest's ask and the move are one `gd` event with a
  sub-kind `g` — not `k`, which `netEv` already uses for the event's own kind (the first draft's `k` overwrote it).
  `NET_V` is 11.
- **The counters** (tries, hearts lost, hearts run out, the play time until the first clear) live in `cg_stat_<me>`,
  which Prog does not list, so they are never synced or sent; 「📊 闯关记录」 in 自由选关 shows them.

`tools/coop-levels-test.js` checks each acceptance item (two phones on a local BroadcastChannel, no backend);
`tools/coop-probe.js` prints the bot's time and hearts lost for all 50, twice (step 1 of the spec).

### Points

**+1 for the FIRST clear of each level, for the person holding the phone
(`_me()`, §6), at most +3 a day per game.** Replays pay nothing. Like §7.32
it is an ordinary entry (`🎮 小游戏`, `一起回家 · 1-1 樱花小路 通关`), the day's
cap is summed from the entries, and the level is remembered *before* the request
so two finishes in flight can't both pay. Which levels have paid
(`cg_paid_<game>_<who>`) and the level records (`cg_save3_*`) are synced to the
person's account (game-save 'play', §7.34), so a second phone knows them; only
two devices finishing the same level at the same moment while both offline could
still both pay. Still no server rule, so the §7.32 warning stands: don't raise
the payouts without one.

### What building it turned up

- **A hidden stage still took taps.** `.cg-stage{display:grid}` beat the
  `hidden` attribute, so the closed stage sat over the menu and swallowed
  every tap. A component that sets `display` needs its own `[hidden]` rule.
- **"Am I the host?" has one answer, `NET.role`.** One check read `G.net`,
  which the guest also had, so both phones ran the enemies and each undid the
  other.
- **A box pushed from two phones barely moved.** Each phone saw only its own
  push, which is never enough, so it gave up. The host now counts a push it
  heard about in the last 0.25 s.
- **Respawning at the flag put a player behind a gate** that only opens with
  two people, with the partner already through: stuck for good. A fallen
  player now comes back beside their partner when the partner stands on solid
  ground, waits (up to 4 s) while the partner is in the air or riding
  something, and only uses the flag when there is no one to come back to.
- **The first sound and the first text cost a dropped frame.** Creating the
  `AudioContext` takes ~50 ms (200 at 4× CPU) and happened at the level start;
  it is now made on the first tap in the menu. Canvas text used the try-out's
  `Nunito`, which the app never loads — it uses the app's own font stack now —
  and the sign and the name tags are drawn once and reused instead of
  outlined every frame.

`tools/coop-test.js` plays every level in the real app with a bot (one phone,
two people and alone, 50/50 each), the payouts, 默契拍拍, the no-pet case, and
360/390/820 in both themes. `tools/coop-live-test.js` logs two phones in on the
live backend and checks every cross-phone mechanic: moves mirrored, hearts,
standing on each other, the gate held from the other phone, pause, the win paying
each person, the two-person box, the seesaw, the guest's stomp on the cloud,
the cannon fired from the other phone, the vents keeping one clock and going
out for the partner's button, leaving, and 默契拍拍 giving one verdict. `tools/coop-net-test.js` does it again
over a simulated phone network (see above; `PHONE_B=webkit` puts the partner on
WebKit, `ONLY=smooth,cuts,…` runs sections). `tools/coop-bot.js` is the bot.
`tools/coop-stars-test.js` is the star and heart oracle (above).
`smooth-test.js` measures both games (a 摩天轮 level, the volcano and a dark night).

## 7.34 🏡 我们的家 — one house, two phones, a garden that takes days

Built 2026-11-25 after a plan page and a playable preview the user tried (house +
garden + upgrades, a city later). Lives in `home.js`, loaded on first open
(`home.js?v=APP_VERSION`); its styles (`hm-*`) go in when the file loads, not
while opening. Doors: the 我们的家 tile on 一起 (`#hm-home`, it says what waits in
the garden), 首页's 今天 when a pot wants water or a flower is out (§7.36), and
「🏡 带它回家 · 去花园」 in the 小窝's panel. Overlay z-index 150, the
seed sheet 155, `game-cover` like the games (§7.32).

- **The 客厅 has its own furniture (since 2026-11-30; it used to copy the 小窝).** Reported with a screenshot: the
  小窝 and the house looked the same — the 客厅 showed 呆呆's blue sofa, table, pink bed and Halloween pieces, and 🏠 房子
  even said 「布置客厅（打开小窝摆家具）」. Now `roomLook()` brings nothing of the 小窝 in; every level's 客厅 has a
  built-in sage 双人沙发 (`sofa2`, where 一起坐沙发 happens), 茶几 (`ctable`), 电视柜 (`tv`), a lamp, a plant and its
  own window (`win`), and is decorated from 🏠 房子 like the other rooms. See 「呆呆的小窝 and 我们的家」 below.
- **Full screen, like a game** (asked for the same day, with 「make the design
  more user friendly」). The house is a 4:3 box, 100 units wide (x runs to 132 at
  Lv2, 142 at Lv3), drawn by `onResize`: on an upright phone about 58 units to
  the screen's width — pots and the two of you twice as big as in a box — and the
  view follows you (dead zone 34–66% of what is visible); a wide screen shows the
  whole house in the middle. It stands at the bottom, under the buttons at the
  top. The buttons at the bottom stand on the lawn: when the lawn is thinner than
  they are tall (82px), the house moves up (`reserve`) so they never cover a foot
  or a pot — unless the screen is wide enough to put them beside the house. A
  phone on its side (`hm-short`) puts the menus in the title row and the chip at
  the bottom between the buttons, or the house shrank to 22px people.
- **Buttons, all labelled.** Top: ✕, where the two of you are, 🪙. Then four
  menus — ❓ 玩法 🌱 花园 🏠 房子 🎁 小店 — each a sheet (closed by ✕, its own
  button again, a tap outside, or Esc; the pressed menu shows it). Bottom: the
  stick, ⬆/⬇ only in the two-storey house (it says which way), 🤗 抱抱 👋 招手 🛋️ 坐下.
  Walking to the garden or back is in 🌱 花园. After an upgrade the 房子 sheet
  closes so you see the new house; the shop stays open for buying several things.
- **The 「下一步」 chip** under the menus says the most useful thing to do now, and
  one tap does it (walks there and waters, picks, or opens the seeds): a drooping
  plant first, then today's watering, then a flower to pick, then a pot to plant.
  Watering only counts today and a flower waits forever — the first order picked
  a flower that had just opened and left its neighbour unwatered for the day. It
  bounces three times when its advice changes, restarted by switching between two
  identical keyframes: re-measuring the page to restart one cost 35 ms of opening.
- **A first visit** opens on a three-step welcome (开始吧 / 看玩法), once; a tap
  on the card never walks anyone behind it.
- **Every screen, measured** (asked: 「make sure fit all device」). 🤗 抱抱 only
  shows when you stand next to your partner — the moment it can be used, and one
  button fewer the rest of the time. Under 390px the bottom buttons shrink, under
  340px they shrink again and the menus' words get smaller, under 300px (a folded
  Galaxy Fold) ⬆/⬇ sits above the stick; a phone on its side gets an 80px stick (the
  112px one made the house so small the two of you were 22px wide); the house's room for them (`reserve`) comes
  from their measured height, not a constant. A short screen measures its one top
  row: the menus stand left of the 🪙, the title takes what is left, and when that
  is too little the menus keep only their icons (iPhone 8 sideways put the title
  under ❓ 玩法). `home-test.js` §9 walks 280×653 → 1920×1080 both ways up, with
  every action button showing on the narrow ones, and fails on two buttons on top
  of each other or one off the screen.
- **Off screen:** the partner gets a 「‹ 名字」 tag at that edge, which walks you to
  where they are GOING — walking to where they were left you halfway when they
  were still on their way.
- **Moving:** tap anywhere on a floor or a pot, push the stick, the stairs button, or tap upstairs.
- **A laptop plays it from the keyboard** (asked 2026-11-25): ← → ↑ ↓ / W A S D walk while
  held — two at once diagonally, ↑ into the room — (a blur stops it — the key-up may never come), F the stairs, Space
  the 「下一步」 chip, E the pot you stand by, H 抱抱, J 招手, K 坐下 / 站起来, 1–4 the
  menus, Esc a sheet or the house. Document-wide while the house is open; never
  while typing or with ⌘/Ctrl/Alt; a sheet open blocks the world keys. Each
  button wears its key (`data-key`, drawn by CSS) only under
  `(hover:hover) and (pointer:fine)`, and ❓ 玩法 lists them there. A pot takes taps a little beside it and on the flower above (±4.6%,
  no more: at Lv3 the pots stand 8% apart, and a first version's thumb-sized zone
  made the whole lawn open the seed sheet). `click`, not `pointerdown`: a swipe
  that starts on the house scrolls the page and must not walk anyone. You stand
  beside a pot (±6.5), not in front of the flower.
- **照片墙:** every solved 今日拼图 (§7.32) is a polaroid pegged on a string under the
  客厅's ceiling (`photoWall()`, four shown, newest first) — behind the 小窝's own
  pieces, clear of the window. The save holds photo ids; the photo's current
  address comes from the app (`api.photo(id)`), so an expired link is never
  stored, and a deleted photo simply isn't hung.
- **一起坐沙发:** the 客厅's own `sofa2` has two seats (`G.sofas` gets `{x, y, w}` from the sofa piece where it stands now —
  it can be moved since v-109, and the seats carry their floor; the seat is 42% up the drawing). A tap on the sofa's
  picture sits you on the seat nearer the tap (`sofaSeatAt`, only when the sofa is the nearest thing drawn there — the 茶几
  stands in front of it); a tap where you sit stands you up. Sitting is only a pose where you stand — the drawing is lifted onto the
  cushion — so walking, stairs and saving never see it; `sit` and `up` travel live, and any move stands you up. Two
  on one sofa: 💕.

### 3D, and walking anywhere on a floor (2026-11-26)

Asked for: 「make it can move up and down also and make it more 3D and more real for the our house」, and
「improve the game performance」.

- **Each floor is a strip with depth** (`LVS[lv].floors`: `back`, where the back wall meets it, and `front`, in
  % of the scene's height). You walk anywhere on it (`band(fi)`: 2.2 off the back wall to 0.6 short of the
  front) and are drawn smaller further back (`depthS`, 0.8 at the back → 1.0 at the front, transform-origin at
  the feet). People are `{ x, y, fi }`: `fi` 0 the ground floor, 1 upstairs, −1 on the stairs. `G0` / `G1` are
  each floor's middle line now: where pots stand and where a walk to that floor arrives.
- **Rooms are boxes in perspective**, drawn as ONE `<svg class="hm-svg">` in the scene's units
  (`preserveAspectRatio="none"`, so x is % of the width and y % of the height): back wall with a picture rail,
  stripes and a skirting board, a floor whose boards (or the kitchen's tiles) run back toward the middle, side
  walls darker away from the light, a ceiling, shade where floor meets wall, a lamp that is lit at night with a
  pool of light under it, windows with curtains and sunlight on the floor. A tiled roof with a gable and a round
  window, the chimney ON its slope with smoke (the flat house's chimney floated above the roof at Lv3), a picket
  fence, stepping stones to the door, the pond in front. Night, dusk, the seasons and 圣诞's snow are colours
  chosen when it is drawn (`tickDay` redraws on a change), not CSS filters.
- **What stands on a floor goes in with the two of you** (`.hm-props` inside the actors layer, no stacking
  context of its own): the house's furniture, the garden's things, the pots, the balcony's front rail — each
  `z-index` by where its feet are. **The two of you and the pet are always in front of all of it** (`ACTOR_Z` = 2000
  on top of y·10; asked 2026-11-30: 「the characters always front」) — so nobody may stand where that would draw them IN
  a piece: since v-109 the floor behind indoor furniture, as deep as the piece is tall, is out of bounds (below). The photo wall hangs on the 客厅's back wall (`.hm-bwall`).
- **Walls are wall at the back and a doorway at the front** (`walls(fi)`, `passY(fi)`: the front 42% of a floor).
  Walking with the stick or keys, a wall is solid there (`wallStop` stops you against it and keeps you from
  stepping back into it from the doorway); a tap that needs to get past one goes forward to the doorways, along,
  and back (`within`). The first version let you through when you were within 0.01 of the wall line.
- **The stick** (`.hm-joy`): eight ways, the same eight the keys give, so the partner's phone walks it the same
  way: `hold` carries `dx dy` (−1/0/1) and is sent only when the way changes. Live messages carry `y` too
  (`HOME_V` 2: a phone on 1 is asked to reopen), and so does the saved place you left (`pos.y`).
- **Opening costs less than the flat house did** (smooth-test, 4× CPU, Lv3 on a 圣诞 night: worst frame 140 →
  119 ms). The first drawing put every board, stripe and picket in its own element (512 in the two-storey house)
  and opened at 175 ms; the same look as one `<path>` per look is 218 elements. The house was also drawn twice
  per open (`tickDay` and `open` both called `renderHouse`); and what stands on the floors goes in a frame after
  the house, while it fades in (`renderProps`).

### Together, and a house that lives (2026-11-26)

Asked for: 「improve the interaction between both character with more real, make the entire design make it more
real for the 我们的家」.

- **💞 互动** replaces 🤗 抱抱 (`data-r="hug"`, `data-a="acts"`): there only when you are next to each other
  (`near()`, or while holding hands, to let go), it opens 抱抱 亲亲 击掌 牵手. You walk up to your partner first, on
  the side you are on and at their depth (a kiss 2.8 apart, a hug 3.2, hand in hand 3.6, a high five 4.4), the two
  of you turn to face each other, and then it plays — `walkMe(…, { act })`, so it happens on ARRIVAL, and the
  arrival sends `act` {k, x, y, f}: the partner's phone puts you where you stopped and plays the same thing
  (`playAct`). Asked from across the room it says to go to them first; with nobody home, that they are out.
- **牵手: whoever moved last leads, the other walks beside them** — `G.lead` is the same on both phones (a tap or
  the stick sends `go` / `hold`, which makes the sender the lead on the other phone), so both phones simulate the
  follower the same way and nothing extra is sent; the heartbeat corrects drift. The follower keeps pace
  (`towStep`: the leader's own velocity plus a pull to the spot beside them, capped): the first version re-planned
  a path every 180 ms, and since a path slows down as it ends, a leader walking toward the follower walked straight
  through them every time — only a screenshot showed it. With furniture in between it walks a path instead. Only the
  CURRENT follower is towed: a tow left over from before wiped the walk a follower had just started themselves (the
  WebKit run caught it). The stairs part you (a hand can't be held up a staircase), and so do the partner leaving and
  being on different floors; 放手 (or L) sends `hand {on: 0}`. A follower who is sitting gets up and goes along.
- **Two people standing still next to each other face each other**, and every few seconds a heart rises between
  them; their name tags step apart (`hm-tagup`) instead of sitting on each other. People blink, and arriving
  home says 「我回来啦～」 with a wave.
- **Everything standing on a floor has a footprint** (`addObst`, from what `renderProps` puts down: the 小窝's
  pieces by their drawn size, the house's furniture from `THING_FOOT`, the pots): the stick and keys slide along
  it, and a walk finds its way round it (A* on a grid of 1 × 0.7 per floor, then straightened with `clearLine`;
  ~1 ms across the whole house). A walk never ends inside one (`nearFree` in `walkMe`: up to the 茶几, not onto it;
  beside a piece rather than right in front of it — a person is as wide as the 茶几 and hid it — and in front rather than
  behind) — except a walk to a seat, which goes to the nearest free square and steps in. A walk is then pulled straight (`route`): a corner you can see past is left
  out, so a doorway's waypoint and a way round the kitchen table don't zigzag together, and a detour's last grid
  square is not a second stop on top of the real one.
- **More of a home:** a bookshelf, a fridge and a plant (the same drawing style: soft fill, darker edge, one
  highlight) — sized against the people: the first shelf and fridge came out doll-sized (w 7) and only a
  screenshot showed it. A clock on the wall (小平房's bedroom, 两层小楼's upstairs landing) whose hands follow the
  phone's own clock: it is an HTML face moved on by the house's minute tick (`clockTick`), because a clock drawn
  into the SVG stops at the minute the house was opened. Not on the downstairs landing: the stairs cover it.
- **The garden:** a low hedge along the fence with round blossoms in the season's colours (none in winter; the
  first version's diamonds read as sweets), tufts of grass in front of the house, birds across a day sky,
  fireflies at night, butterflies on a spring or summer day, the tree swaying. All of it stays still under reduced
  motion, and the house is still one drawing (226 elements at Lv3).

### The garden: derived, so two phones can't disagree
- A planting is `{id, seed, at, by, w: {date: bits}}` — bit 1 CS, bit 2 YY;
  dates are each phone's own (§2). `grow()` derives the stage from the waterings
  alone: one of you = one step, both the same day = two, five steps a flower. A
  growing plant last watered 3+ days ago droops (`WILT`), and the watering that
  saves it doesn't grow it. A flower never droops; a watering dated after today
  waits for its day.
- Every change is an action (`plant`/`water`/`pick`/`pos`); `apply()` returns
  null when it no longer makes sense on the save (watered twice, picked twice,
  pot taken), which is what makes replaying it after a refused write safe.
- A flower picked: `picked`+1, `album[seed]`+1, `log` [date, who, seed,
  plantingId] (last 30). `petExpDerived` adds `picked × 20` (so 小窝币 +10), and
  `petBase` rebases it on re-adopting (§4.5). The save loads with the other EXP
  sources in `_loadStatsSources`: without it the EXP would freeze behind its
  stored high-water whenever the save isn't loaded.
- Seeds are free (only permanent things cost coins): 小雏菊/向日葵 from the
  start, then 郁金香 3, 绣球花 6, 薰衣草 10, 月光花 15 flowers picked; each
  festival's seed only in its window.

### One save, compare-and-set (`game_saves`, `game-save`)
- RLS on, no policies; the function is the only writer and keeps the rules
  (§0.0): known games only, 16 KB, `picked` only grows and by at most one per pot
  per write.
- The phone keeps `srv` (last saved), `pending` (its own unsaved actions, also
  in localStorage per login, so they survive closing or a dead network) and
  `remote` (the partner's actions heard but not yet saved). What you see is
  srv + remote + pending through `apply()`. A refused write (409) hands back the
  newer save and the pending actions replay on it; one that no longer applies is
  dropped and said out loud, naming who got there first (`firstBy`) — unless it
  is our OWN action already in the save (`landed`). That case is real:
  `_fetchWithRetry` resends a write whose answer was lost, the resend is refused,
  and the first version then told the user their partner had picked the flower
  they picked themselves. The two-phone test caught it.
- Every newer save goes through `setSrv()`, which tells the app (`onSave`); the
  phone that lost a race used to keep the old flower count, so its EXP and 小窝币
  lagged.
- A save refused outright (4xx, not 409) drops the pending actions and reloads
  instead of retrying forever; five lost races in a row retry 2.5–4.5 s later.
- **An action that builds on the partner's unsaved one waits, it is not dropped.**
  The partner plants, you water within the second: your phone has *heard* the
  planting (`G.remote`) but not *loaded* its save, so `apply()` on the save
  found no pot and the watering was thrown away as lost — silently, one run in
  four of home-live-test. `flush()` now keeps an action that applies on top of
  `G.remote`, saves the rest, and loads the partner's save 1.2 s later (their
  `saved` usually arrives first); `flushOnClose` keeps such an action on the
  phone for the next open. Only when the partner's action expires (30 s) is
  ours dropped. home-live-test §8a forces it by holding the reads back.
- Upgrades (小平房 600, 两层小楼 1500) and festival pieces are decor-buy
  purchases with `hm_*` ids (`Data.buyHouse`): one wallet, the buyer is the login.

### Live: where you are is never stored
- Event `hm` on the couple's channel (§7.235), `Live.want('home')` only while
  the house is open. A tap is ONE message (`go`: from, to); holding ◀ ▶ is `hold`
  and `stop`; a heartbeat `st` every 12 s corrects drift; `hi` on arrival
  (retried until the channel has joined, and again on waking). `bye`/`away`
  carry where you were, so the partner's phone says 「上次在花园」 at once — the
  save of it lands a moment later. Garden actions travel as `op` (shown on
  arrival) and `saved` {rev} makes the partner reload. Idle, the two phones send
  about 10 messages a minute.
- Never trust the wire: our own login on another device is not the partner,
  positions must be in range, and a different `HOME_V` asks both to reopen.
- The pet follows whoever moved LAST — the same rule on both phones, so it is
  in the same place on both.

### Festivals and seasons
- `api.themesAt(date)` returns EVERY theme active that day, not only the winner:
  on 12-24 the 周年 takes the sky (a banner on the roof) and the garden still has
  its 圣诞 snow. A festival's window — shop, seed, bought pieces on show — runs
  from a week before to 2 days after (7 after the anniversary). Bought festival
  pieces come out by themselves every year in that window and are listed as
  stored otherwise. Night and dusk follow `data-period` (§7.15); the seasons tint
  the tree and the grass.
- Opening costs one ~64 ms task at 4× CPU the first time and none after (it was
  62 + 76 ms):
  the list under the house is drawn two frames later, the size comes from the
  ResizeObserver instead of a forced layout, and the app behind goes still
  (`game-cover`) a frame after the house paints.
- **Opening comes in stages** (2026-11-27), because smooth-test's 「我们的家 opens」 had sat on its 120 ms line since
  v-79 and failed on and off (worst frame at 4× CPU: v-84 85–138 ms over twelve runs, v-85 110–167). A trace with every frame marked showed two
  frames doing too much: the first one (the buttons, the house, laid out at no size and then again at its real size
  when the ResizeObserver answered) and the next one (the furniture, plus the restyle of the ~3000 elements behind the
  house that `game-cover` causes — 50–60 ms on its own). Now: (1) the buttons, and the size — the house's layers
  stay `display:none` (`hm-unsized`) until `onResize` knows it, so they are styled and laid out once; (2) the house
  and the sky; (3) the furniture, and then `api.ready()`; (4) the app behind goes still (`requestAnimationFrame(
  _gameCover)` in `ready`, with a 700 ms fallback). The house fades in over 0.3 s, so nobody sees it arrive in parts.
  Worst frame 90–95 ms, three runs out of three. About a third of the first frame's layout is first-use fonts (the
  800/900 CJK weights and emoji): warming them first took it from 33 to 21 ms — not done, noted.

### 🎨 布置 — pieces you place yourselves (2026-11-29)

Asked: 「can help add more decoration for the garden and house so can design itself」 and 「show me more items」; a design
preview (every piece drawn, the real house before / after, mock-ups, a picks form) came back 「can add all」, then
「make sure the placement can be logically and which front which back, can use house logic and try to improve more
better experience」. Outside festivals the 小店 had sold one thing, the 花园小路灯, and every piece stood in a fixed place.

- **35 pieces** (`DECO`, `hm_d_*`): 14 for the garden, 13 for the rooms, 8 for the walls, drawn in the house's own language
  (100×100, soft fill, darker outline of the same hue, one highlight, `SH`), 30–180 小窝币, 2780 in all. **Sold by where they
  go** (asked 2026-11-30: 「house item should buy at house, the small shop can show outside house item」, 「and the house
  should be same」): 🎁 小店 has 花园 / 节日 (what stands outside; it opens on 节日 while a festival's shop is open), 🏠 房子
  has 房子 / 屋里 / 墙上 (the upgrades, then what goes inside) — the same tabs and cards (`tabsHtml`, `decoCards`), each
  saying where the other kind is, and 布置's 「去买」 opens whichever sells the tray's tab. All through decor-buy, one wallet
  with the 小窝. **decor-buy charges an id once**, so a small piece you may have several of has an id per copy (`hm_d_bush_2`,
  `max`). The festival pieces bought before (`FEST_PIECES`: the lamp, 雪人, 舞狮, 信箱, two 兔子灯, two 南瓜灯) are pieces
  too: still only out in their festival, in their old row on the lawn until you move them, and 「↶ 放回原处」 sends them back.
- **The save:** the home save's `deco`, `{ id: [x, y, flipped] }`; a piece you own that isn't in it is 收起. Two new actions
  on the garden's pipeline, `place` (put out, move, turn) and `stow`, so compare-and-set, replay after a refused write and
  the partner's phone (`op`) all come for free. `dzNorm` keeps ids it doesn't know (a newer app's pieces survive an older
  phone's save); the function needed no deploy (`norm()` keeps unknown fields).
- **Where a piece may stand is the house's logic, not a box on the screen** (`dzRegions`, `dzClamp`, `dzFree`):
  - garden pieces on the garden's lawn up to the house, the strip of lawn in front of the house, and the balcony; room
    pieces on every room's floor but the stairs; wall pieces on a room's back wall, low enough to stay under the ceiling;
  - a room's side walls lean in towards the back (`dxOf`), so its x-range is taken **at the depth the piece stands, less
    the piece's own half-width** — a wide piano never pokes through a wall, at the front or at the back;
  - **never inside anything:** a piece's footprint (the same one you walk round) may not overlap the house's furniture, the
    小窝's pieces, the pots, the tree, the pet house (`G.obst`, less the walking margins), the pond, or another piece; a rug
    may lie under things but not in the pond; a wall piece keeps clear of the windows, the clock, the 小窝's window and
    pictures and the other wall pieces (measured from the page). `dzFree` looks outwards in rings for the nearest clear
    spot, so a drag slides round things instead of through them, and so does a piece put out from the tray or nudged with
    the keys. Saved places are clamped on drawing, so an upgrade that moves walls never leaves a piece inside one.
- **Front and back, the house's own rule:** a piece is nearer the further down the scene its feet are (`z = y × 10`),
  among the furniture; the two of you and the pet are in front of all of it (`ACTOR_Z`); a rug lies under everyone
  (z 3); a wall piece hangs behind everything on the floors (z 2); the balcony's rail stays in front of the pieces on
  the balcony. You walk round big pieces — **but
  never across the front strip of a floor** (`passY`), where you go from room to room: a wardrobe dropped in a doorway
  would otherwise have shut someone in.
- **布置 mode** (`arrOpen` from 🏠 房子 or 「去摆」): the walking buttons and menus give way to a top bar and a tray of your
  pieces. The house shrinks to stand **above** the tray (onResize reserves it), so what you drag is never under it; on a
  phone held sideways the tray stands at the right instead (`G.viewW`, `viewW()`) and the house keeps its height — 844×390:
  326 px against ~200 with the tray below. Tap a piece to pick it up, drag it (the view pans at the edges; a drag on empty
  ground pans it), and where it may go glows softly while you drag (`dzZones`); ↔ 翻转, ↶ 收起, 完成. Laptop: arrows, F,
  Delete, Esc.
- **Two phones:** each drop is one save action; while you drag, `dz` messages (every 120 ms) move the piece on the
  partner's phone, and 「A1 在布置家里」 says why. `HOME_V` is 3.

Found building it: **`.hm-pin` was already the pet's wrapper** — the pinwheel's blades used it, the §1.1 collision again;
every class here is `hm-dz-`. **Anything appended to the page's body is hidden while the house is open** (`game-cover`):
overlays belong inside `.hm-root`. The demo store keeps a save as `{ data, rev }`.

`tools/home-test.js` §13 (46 checks: the catalog, the shop and its ledger, 去摆, a real drag, the rules of where things go
— beds, pots, the pond, rugs, walls, windows —, walking round, z-order, night glow, the lamp, the keyboard, festival tab,
360–1280 both themes, reduced motion); `tools/home-live-test.js` §9b (bought in the real 小店, seen on the other phone,
moving while dragged, the drop, the flip and 收起 followed, the server's save).

### 🐾 呆呆的小窝 and 我们的家 — one room each (2026-11-30)

Asked with a screenshot of the 小窝: 「what different this and the house … need to be more indicate specific like that is
the room for 呆呆 then the 房子 is the main house, the decoration also cant be same ady」. A plan page with mockups made
on the real house came back 「this can push」 (the recommended options), with 「the characters always front」 on the way.

- **Names:** the pet's room is 「${petName}的小窝」 (`nestName()`, follows a rename; 「小窝」 with no pet) on 一起's tile,
  the page header, 「装扮呆呆的小窝」 (index.html `.pet-decor-name`) and its shop; the way back is 「🏡 回我们的家」. 小窝币
  is the currency and keeps its name.
- **呆呆's door is the garden's 宠物屋** (every level; 小木屋 got one): `doorHtml` draws it with a 「🐾 呆呆的小窝」 tag (under
  the two of you), `data-door="nest"`; a tap walks you there (`after.door`) and `goNest()` closes the house and opens the
  小窝. 🏠 房子 has 「🐾 去呆呆的小窝」 too. The house API gives `nestName`.
- **Nothing is sold in both shops.** 小窝's `retired: true` pieces (小壁炉, 星星彩灯) and the house's `DECO_RETIRED`
  (鱼缸, 猫爬架) are off sale — `decorInSeason` / `decoCards` — and keep working for anyone who owns one. The garden's
  festival pieces were redrawn as different objects: 南瓜小路灯, 月亮小路灯, 红灯笼串 (same ids, so owned ones simply look
  new). 合照 differ by name (全家福 / 我们俩的合照).
- **New in 呆呆的小窝's shop:** 宠物软窝 60, 食盆水盆 30, 玩具篮 40, 小帐篷 70, 骨头抱枕 35, 猫爬架 70 (codes `bl`–`bq`, never
  reassign), and 圣诞小窝垫 (`br`, 圣诞) and 骨头彩旗 (`bs`, 节日) in place of the retired two. decor-buy needs no change
  (it records whatever id is bought).

### 🌠 The night sky — stars that twinkle, the real moon, 流星 (2026-11-30)

Asked: 「can add some animation on the star and add 流星」. The house's night had ten static 3 px dots and a flat full
disc whatever the date; 首页 had twinkling stars and a 流星 every 11 s that nobody on a phone could see.

- **The house:** thirty stars from a seeded list (`STARS`, the same every night), three sizes, the four brightest drawn
  four-pointed (`hm-spk`) and turning a little as they flare; each twinkles on its own length and phase (custom
  properties on one keyframe — 30 compositor animations, nothing on the main thread); a faint Milky Way (one gradient);
  **the moon is the app's own `moonSvg`** through `API.moon()` (§7.15 — the house drew a full moon every night). 中秋 keeps
  its big golden disc.
- **流星 are worked out, not sent.** Time is cut into 15 s slots; each slot's 流星 come from a generator seeded by the couple
  (`API.matchId`) and the slot (`meteorsIn`): where, which way, how long, how fast — as fractions of the sky, so a phone and
  a laptop agree. Both phones show the same one at the same moment and the channel carries nothing. ~2.5 a minute on an
  ordinary night; **on a real meteor shower's peak nights 2–4 every 15 s** (`SHOWERS`: 象限仪座 01-03, 天琴座 04-22,
  宝瓶座η 05-05, 英仙座 08-12, 猎户座 10-21, 狮子座 11-17, 双子座 12-13 — the evening the peak night begins, ±1; before 06:00
  it is still last night, `nightOf`), and coming home on one says so once a night.
- **They fall behind the house** (in `.hm-sky`, the back layer) and a short sky — a phone on its side — shortens the fall so
  it ends in the sky rather than behind the roof.
- **A wish:** while one is in the sky (and 1.8 s after), a tap on the open sky — above the roof, or well above the fence
  beside it (`inAir`) — makes a wish instead of walking: words over you, ✨, and `wish {id}` on the channel; the partner's
  phone shows it, and a wish from both on the same 流星 ends in hearts on both. Once a 流星 each.
- **The wish window runs on `performance.now()`, the schedule on `Date.now()`.** The schedule must agree with the other
  phone; the window must not — under a test's fixed clock (and a phone's frozen one) a wall-clock window never closed, and
  every tap on the sky would have been a wish. `metLastT` keeps a stopped clock from flying the same 流星 twice.
- **首页:** the 流星 flew tail first (bright end at the back) and down behind the cards. Now there are two (11 s from the left,
  17 s from the right), head first, crossing the strip above the couple's card; path and tilt are both in vw, so the
  streak points the way it flies on any screen, and from 600 px up each keeps to its own side (a tablet's strip is shallow, a
  laptop's open sky is beside the column). Five more stars sit in that strip — on a phone it is the only sky the cards leave.
  The reduced-motion rule names `.ss2` too: its own rule outranked the blanket one.
- None of it by day, behind a hidden page, or under reduced motion (the stars stay, still).

`tools/home-test.js` §14 (34 checks: day, thirty stars twinkling, the moon = the home sky's, the schedule the same on another
screen, the shower calendar across a new year, a 流星 falling on its own behind the house, a wish by a real tap and not a
walk, once a 流星, the walk back after, reduced motion, 中秋, 360×740 / 844×390 / 1280×800); `tools/home-live-test.js` §9c
(the same next 流星 worked out on two phones, a wish seen on the other, both on one → hearts on both); `tools/nav-test.js` §10
(首页: stars above the card, each 流星 head first and never behind the card at 360 → 1280, none by day, still under reduced
motion).

### 🔊 音箱 · 💻 电脑 · 🎹 小钢琴 — a house with sound (2026-11-30)

Asked: 「in the house can buy speaker and computer, speaker to come out with sound, then the computer can display video or
music」, then 「小钢琴也能弹」. A design preview with a listening demo came back with picks: speaker + computer (no record
player), the app's 4 songs + a music box, songs added by upload or by asking Claude, all four screens, the same song at the
same second, louder near the speaker, the pet sways, 💞 互动 gets 跳舞.

- **Two pieces in 🏠 房子 › 屋里** (`DECO.speaker` 120, `DECO.computer` 200), placed with 🎨 布置 like any other; the 小书桌
  lost the monitor it was drawn with (it never worked). A piece that does something carries `data-av` and takes a tap
  outside 布置: you walk up to it (`avTap`, `after.av`), then the speaker plays or pauses, the computer opens its screen,
  the piano its keys.
- **The sound is heard from where it stands** (`hearFrom`): the speaker (or, with none out, the computer's own little
  speaker at 55%); near is loud, another room on the floor ×0.72 through a 1.5 kHz lowpass, another floor ×0.6 / 950 Hz,
  the garden ×0.42 / 650 Hz, and a StereoPanner by where it is (`auPlace`, on every move). **iOS ignores
  `<audio>.volume`**, so the file goes through Web Audio: one `<audio>` → MediaElementSource → gain → lowpass → pan →
  master (🔇 per phone, `hm_mute`). The piano has its own gain/lowpass/pan from where IT stands.
- **Sound needs a tap**: the first click anywhere in the house (`onClick` → `auUnlock`) starts the AudioContext and plays
  a silent clip through the `<audio>`, which lets it play later without one. A song the partner starts before this phone
  had a tap shows 「· 点一下听」 on the bar.
- **The unlock clip must be one Safari can decode** (reported 2026-12-01 from an iPad: 「choose song not working」, v-111). It
  was a WAV with no samples: Chrome plays that, WebKit fails it (MEDIA_ERR_DECODE), the rejected `play()` set `unlocked`
  back to false, and `muApply` then ignored every change no tap on that device had started — the partner's pick, the next
  song — while the screen said the new song was on. A tap re-unlocked it, so it looked random. Now `SILENT` is 50 ms of real
  silence, and only a `NotAllowedError` counts as still locked (our own song replacing the clip rejects it with an
  AbortError). Every Chrome check passed throughout; `home-test.js` §15's iPad block, run with `BROWSER=webkit`, fails on
  the old clip. **Any audio or media change: run §15 in WebKit too.**
- **iOS:** an `AudioContext` comes back *interrupted* (not suspended) after the screen locks or a call, so `auWake()` resumes
  any state but running, on every tap and on coming back; and Web Audio is ambient sound there, muted by silent mode, so
  `auSession()` sets `navigator.audioSession.type = 'playback'` while the music plays or the piano is open (`auto` after).
  ＋ 加一首's file input waits inside `.hm-root` while the picker is open, and a length the `<audio>` never reports is read
  with `decodeAudioData` after 4 s (`upLength`).
- **The music box is played by the phone** (`TUNES`: NOTE:BEATS strings, a melody and a bass the same length, `pluck` =
  a sine with a few overtones that rings away, scheduled 0.3 s ahead on the audio clock). Only tunes old enough to be
  nobody's: 小星星, 欢乐颂, 致爱丽丝, 绿袖子, 卡农, 友谊地久天长, 铃儿响叮当 (in 圣诞's days). **A melody goes in only
  once checked note by note** — 茉莉花 and 摇篮曲 are waiting for that; a wrong 茉莉花 is worse than none.
- **The same song, the same second, on both phones** — and nothing streams: what is playing is `G.mu = { id, at, on,
  pos, mode, rev, by }` (`mu` on the channel; rev orders changes, a tie goes to CS). Each phone works out where to be
  (`muNow`: walk from the song that started, one after another), and a song that ends moves on by the same rule on both
  (`songAfter`: next / the same / a shuffle seeded by when the song started); CS (or whoever is home alone) re-announces
  it. A partner coming home is told on every `hi` (`avHello`, throttled on `performance.now()` — a wall-clock throttle
  never reopened under a test's fixed clock) and the heartbeat carries each phone's `mr`/`tr`, so a missed change is sent
  again within 12 s (`avBehind`): the first two-phone run caught the song never reaching a partner who came back. The
  last one out takes the music along. While the house plays, the app's ♫ waits (`API.song.hold/free`, like a game's).
- **The computer's screen** (`.hm-av-mon`, inside `.hm-root` — game-cover hides body overlays): 🎵 音乐 (the list,
  ⏮⏯⏭, 🔁/🔀/🔂, 🔇, ＋ 加一首), 🖼️ 相册 (your photos, one every 5 s, the same one on both phones — `ph`), 🎬 小电影
  (`API.films`: the latest 周年 film and the 生日 surprises you received, replayed over the house, the next 周年 locked),
  📺 一起看 (YouTube's own player from youtube-nocookie, ≥ 200 px each way, never hidden — closing the screen moves it into a
  small window, v-109 below;
  `tv` carries the video, the second and whether it plays; a local play/pause/seek is followed by both, echoes ignored for
  1.2 s; ❤️😂😮😭👏 travel as `rx`; the list is the save's `tv`, ops `tvadd`/`tvdel`). A video stops the music. The room's
  computer shows what is on (music bars, the photo, the video's thumbnail) — swapped in `.hm-av-scr`.
- **Your own songs** (`songs` function, `supabase/sql/2026-11-30-songs.sql`: a `songs` table with RLS and no policies, a
  private `songs` bucket, 20 a couple, 10 MB each): `start` hands a signed upload URL for one path, the phone PUTs the file
  (XHR, for the progress), `done` checks the file is really there and its size, then writes the row (a resent `done`
  gets the same row). The uploader is the session; only they can delete it. Each phone downloads a song once
  (Cache Storage `hm-songs-v1`) and plays it from a blob URL — same-origin, so Web Audio can use it. **Deployed 2026-11-30 11:10.** **＋ 加一首 shows
  only once `GET /songs` has really answered** (`_homeSongs.ok()`; `maybe()` says whether to ask). A function that
  isn't deployed fails the browser's preflight, which fetch reports as a network error, never as a 404 — the first
  version took "no answer" for yes, showed ＋, and the upload failed as 「网络不太好」 (reported 2026-11-30). A failed
  upload says why inside the upload box (`u.err`): the house's toast is behind the computer's screen.
  `tools/backup.js` pulls the files too.
- **🎵 我们的歌单 is one checklist both phones share** (asked 2026-11-30: 「can remove this or make it as checklist… and allow
  rename the song」, then 「make it more user friendly」, 「make sure fit mobile and laptop」). The home save's `pl` —
  `{ off: [song ids], n: { id: name } }`, two actions `songoff` (`k`, or `ks` for a whole group) and `songname` on the
  garden's pipeline — so compare-and-set, replay and the partner's `op` come for free, and `plNorm` keeps it in shape.
  `songsAll()` is every song with `off` and the name applied (`n0` keeps the original); `songList()` is only the ticked
  ones, which is what plays, skips and shuffles; `songById` looks in all of them, so a song unticked while it plays
  plays on and is followed by the next ticked one. Unticking anything re-anchors `G.mu` on the song playing now, or
  `muNow`'s walk would be redone on the new list and jump. ✏️ 编辑歌单 shows every song with a tick, ✏️ and (your own
  uploads) 🗑; 全部打勾 / 全部取消 per group; the last ticked song can't go. A rename is for both phones; empty or
  「用原名」 gives the original back. Enter saves, **Esc cancels the name, not the screen** (onKey looks at the text box
  first), and the name box is 16px (an iPhone zooms into anything smaller).
- **While the computer's screen is open, `say()` speaks on the screen** (`.hm-av-say`). The house's toast lives in the
  scene's layer, which is under the screen whatever its z-index — a test that checked `z-index > 70` passed while
  the message was invisible; the test now measures that the message is inside the screen.
- **🎬 小电影 holds ONE 周年 film, from 两周年 on** (`_anvFilmOcc`, `ANV_FIRST = 2`; asked 2026-11-30: 「skip 一周年
  only show 二周年 and future … lock until 24-12-2026 only can auto unlock」): the latest occasion whose day has come, to
  replay; before that, the next one, 「🔒 还有 N 天」, unlocking by itself on its day (the device's date, like the film;
  the 悄悄话 inside stays the server's to release, §7.258).
- **The screen is the computer's.** `avScreenOpen` refuses with no computer placed (「在 🏠 房子 › 屋里 买一台 💻 小电脑…」),
  and putting the computer away closes it; the bar under the menus still runs the speaker's music. Reported 2026-11-30:
  the bar opened 一起看 in a house that had only a speaker.
- **🎹** ten white keys and their black ones, an octave down / up; a laptop's A–; and W E T Y U O P. A key sounds at the
  piano and travels as `pk` (≤ 16 a second); the partner's phone plays it from the piano's place.
- **💃 跳舞** joins 💞 互动 only while a song plays; the pet sways to the beat. All of it still under reduced motion. Since
  v-109 it lasts until someone stops it (below).
- `HOME_V` 4 (5 since v-109).

Found building it, both the §1.1 trap twice in one hour: the piano keys used **`data-key`**, which the house already
puts on its buttons as the keyboard-hint label — every menu tap was taken for a piano key; and the piano panel was
**`.hm-keys`**, the class of ❓ 玩法's keyboard section, which is `display:none` on a phone — the piano would never have
shown on one. They are `data-pk` and `.hm-piano` now.

`tools/home-test.js` §15 (the catalog and 屋里, the list, every tune's two voices, a tap on the speaker playing through Web
Audio with the app's ♫ waiting, the lights and the screen, loudness and muffling and left/right from five places, the
music box, the four screens, YouTube links, Esc, pause, the next song, 跳舞 waiting for music, the keys and a note,
nothing to play from, 360 / 844×390 / 1280 both themes, reduced motion); `tools/home-live-test.js` §9d (the same song at the
same second, a pause from the other phone, coming home mid-song, a piano note across, a video on both and the music
stopping for it — YouTube's script a stand-in).

### 🛋️ The house made logical — a video in a small window, furniture you can move and can't stand in, 跳舞 together (2026-11-30, v-109)

Three asks in one afternoon, with screenshots: 「can this display on the screen while this still running after close the pop
up, and also can auto close the main sound from the page」 (一起看), 「this no logic, can help the free furniture also can
move? and the table should block the road」 (CS standing on the 茶几), and 「when i click dance, another characters no dance
… deep checking this kind of things」.

**📺 The video goes on in a small window** when the computer's screen closes (or shows another tab):
- YouTube's player lives in a box of its own (`.hm-tv`, `UI.tvBox`), made once (`ytMount`) and **never moved in the page**
  — an iframe that is moved is reloaded, and a reloaded player on an iPhone may not start again without a tap. On 📺 the box
  sits exactly over the screen's video space (`hm-tv-dock`, z 72 over the screen's 70, clipped where the screen's list
  scrolls it away, as any page clips a video); closed, it is a window over the house (`hm-tv-mini`, z 66: above the sheets and
  the piano; 72 while the screen is open on another tab, in its bottom corner, clear of the tabs). `tvPlace()` puts it right
  on every change (open, close, tab, re-render, scroll, resize, a short follow while the screen grows in).
- **YouTube's rules hold:** never smaller than 200 × 200 (16:9 when there is room; on a phone held sideways the bar goes to
  its side, `hm-tv-side`), nothing in front of it — the reactions now float up out of the row under the video and off the top
  of the window, never over the picture (they used to fly over it). That is also why it can't play inside the room's little
  computer: at that size the player is far under 200 px, so the room's computer shows the thumbnail.
- The window: the title, ⇲ (v-110, asked 「can make the video pop adjust the size?」: a tap goes to the next of 小 / 中 / 大
  / 最大, a drag on it sets any size, growing away from the corner it is nearest to; never under 200, never past the free
  space; each phone keeps the size it really ended up, `hm_tvw`), ⤢ (back to the big screen), ✕ (stop watching here — a
  partner who is home watches on; with nobody home the video waits where you stopped it), kept clear of the buttons at the
  top and the bottom (`tvArea`, measured). The computer put away, a 小电影, or the house closing ends it.
- **Sized from any edge or corner, put down anywhere** (v-113, asked 「can make it more flexible to adjust the size?」): a frame
  round the player (`TV_PX` 6 at the sides, a foot `TV_PB` 12 with two grips) and eight grips (`.hm-tv-rs`, `rsDown/Move/Up`)
  in the frame and just outside it — the side across from the one held stays put, 16:9, 200 to the free space. **No grip may
  reach over the player** (YouTube's rule; the top corners reach 4px in, under the bar's buttons' edge, never into a button).
  Dragged by its bar it stays where it is dropped (`hm_tvp`: 0–1 across and down the free space, so a turned phone keeps it
  in the same part of the screen; within 24px of an edge it sits on that edge); a phone that kept a corner (`hm_tvc`) starts
  there. Two quick taps or a double click on the bar: 最大, and back (`tvMax`; counted from `pointerup`, because iOS sends no
  dblclick for a finger). While a finger sizes or moves it the player takes no pointer (`hm-tv-drag … iframe`), so a drag over
  the video doesn't vanish into YouTube's frame.
- **A skip on this phone's player stays and goes to both phones** (v-113, reported 「the video cant skip」). `tvSync` runs every
  250 ms and seeked back whenever the player was 1.5 s off the shared second — the player's own bar, a double tap or an arrow
  key lasted a moment. It now remembers where the player was (`G.ytLast`) and a jump playing can't explain (ahead of where it
  could be at its rate, or back) is the person here: `tvSet` to that second, sent like a pause. Not right after a jump of our
  own (`G.tvMute`; `ytLast` is null until then — after `loadVideoById` a player still reports 0 for a moment, which would
  otherwise read as a skip back to the start and send the partner there).
- **The room's computer plays along** (v-110, asked with a picture of it: 「for the monitor can move also while the video is
  playing」): YouTube's player can't play in something 80 px wide, so `tvScreen` shows the video's own pictures — its cover
  and the three moments YouTube publishes (`mq1–3.jpg`) — taking turns with a slow zoom (`hm-av-reel`, `hm-av-fr`; a live
  stream has no moments, only a grey stand-in 120 wide, so `tvFrames` asks once per video and cycles only real ones), a red
  dot while it plays and how far along it is (`tvProg`, when this phone has the player). A paused video holds still with ⏸
  (`vpause`), behind the slideshow and the music. Named `hm-av-reel`, not `hm-av-vid`: that is the big screen's video space,
  and the first name collided with it (§1.1 again).
- **✕ on the video that is playing, in 我们的片单** (v-110, asked 「need to remove the link when dw to see ady」): it is
  taken off for both phones (`tvOff`: the `tv` message says `gone`, `tvLive()` is false, `HOME_V` 6). Before, it played on
  and its next 「playing」 (`ytTitle`) put it straight back in the list.
- **The app's own song waits while a video is up** (`quiet('tv')`). The house's music and the video now hold it as two
  reasons in one set (`QUIET`); they used to share one flag, so the video stopping the house's music handed the app's song
  back while the video played — the reported bug, exactly.

**The house's own furniture is 🎨 布置's** (`builtins()`, ids `hm_b_<kind>` and `hm_b_<kind>_2`, the same from level to
level, so a moved sofa stays where it was put after an upgrade, clamped into the new rooms): listed first in the tray's 屋里
as 房子自带, dragged like any piece, never put away — ↶ 放回原处 sends it home (the level's `things`). Saved in `deco` like
the rest; `dzNorm`'s pattern already let the ids through, so an older phone keeps them, and `HOME_V` 5 asks a phone on 4 to
reopen (it would draw them at home and walk through them).

**Furniture you walk round, never stand in:**
- **Indoor pieces block wherever they stand, and so does the floor behind them, as deep as they are tall** (`addObst`'s
  `back`: `drawnH` from `ART_TOP` / `DECO_TOP`, the top of each drawing measured from the art). The two of you are drawn in
  front of everything, so standing behind a piece WAS standing in it — CS between the sofa and the 茶几 looked like CS on the
  茶几. Placing a piece minds only its footprint (`py0`).
- **The front of every floor stays clear of indoor pieces** (`WALKWAY` 2.6: `dzRegions` keeps them behind it), so the way
  from room to room is always open — this replaces "pieces on the front strip don't block", which let you walk through them.
- The default 客厅 moved to leave that way open: the sofa back against the wall (y 84.2; Lv3 85.2), the 茶几 just in front
  of it (88.2; 88.6), Lv2's 盆栽 a step back (88.4). Before, there was no row of floor in front of the 茶几, so every walk across
  the room went behind the sofa or through the gap — which is how CS got onto the table.
- **…and as wide as a person is drawn** (`CHAR_HALF` 2.8, a second rect per piece marked `behind`), not just their feet
  (`BODY_X` 1.2): with feet-width only, someone half behind the 茶几's edge was still drawn over it. The first pictures of the
  build caught it, not a test.
- **Up from the sofa you step out** (`standUp`): sitting, you stand where the seat is — in the sofa, behind the 茶几 — and
  standing up for a dance left YY on the table in the first pictures. A walk that follows replaces the step.
- **A walk slides along furniture instead of cutting a corner into it** (`stepActor`, as `holdStep` already did for the
  stick): the turn at a corner kept the old speed for a moment and carried you into the edge.
- Someone standing where furniture now is (it was moved onto them, or a place saved before these rules) steps out to the
  nearest free spot on both phones (`unstick`, in `renderDeco`).

**💃 跳舞 is a state, like holding hands:** both of you and the pet (`hm-pdance`) dance to the beat until one of you walks,
sits or taps 停下来, the music stops, or one of you leaves. Each of those already reaches both phones, so each phone ends it
on its own; only 停下来 is said (`dance` {on: 0}). Why the other one didn't dance: it was six seconds of one pose, and a
partner on the sofa sat it out — `.hm-sit`'s `animation: none !important` comes later in the stylesheet than the dance's —
while their own phone stood them up without telling yours. **Every 💞 互动 now stands both up on both phones** (`playAct`),
and the arriving walker's walk ends on the other phone when the action arrives.

`tools/home-test.js` §16 (55 checks: the window docked and closed — the same frame, never reloaded, ≥ 200 × 200, nothing in
front at its middle and corners, clear of the buttons, a sheet under it, dragged to a corner, ⤢, another tab, ❤️ off its top,
✕ with a partner home and with nobody home, the computer put away — at 360 / 390 / 430 / 844×390 / 1280 both themes and
reduced motion; the app's song waiting through the music stopping; nowhere to stand between the sofa and the 茶几, the front
of the 客厅 a clear way, a tap on the 茶几 and on the sofa, the door to the kitchen on free floor only, the walkway clamp, the
tray's 房子自带, a moved 茶几 put back, a moved sofa's seats; dancing with a partner on the sofa, the pet, still at 7 s,
停下来, the partner's ask and walk, the music, your walk, a hug from the sofa, reduced motion); `tools/home-live-test.js` §9e
(the same on two phones, and a moved 茶几 followed and kept by the server).

### 😴 The real look, and a bed you sleep in — T1 (2026-12-06, v-115)

Asked: 「for the 我们的家 really need design more real」. A preview built on the real house (today vs new, day / dusk /
night, phone and laptop) came back 「yes, build it」, with T1 from the 家 plan (the bed, lights, seats).

- **The look** (`home.js` art and `renderHouse`): one light from the upper right; wallpaper, dado and skirting, boards
  each a shade of their own, curtains on a rod, ceiling lamps; lit clouds, far hills (`.hm-hills`), a lawn with light and
  shade, the pond ringed with stones, a stone foundation; a front-view double bed at 1.3× with two bedside tables; the
  stairs a solid flight (the climb still runs bx→tx; it stays on the treads). **Upright phones draw the house bigger**
  (`want` 44 units across, and only from the highest room down — the sky may run behind the menus), so home-test's layout
  check asks that the ROOMS clear the 「下一步」 chip, not the sky, and the garden walk that you are in view, not that the
  view reached x 0. Furniture is found by its id (`data-dz="hm_b_sofa2"`), never by a colour: the new look recoloured it.
- **The bed's two spots are seats** (after the sofa's, `G.beds`, `seatsUpdate`), so walking there, the partner's phone
  (`sit`/`up`) and standing up on a walk or 互动 were already there. Lying down (`hm-inbed`, `hm-sleep`): a little smaller
  (`ZS` .8), lifted until the eyes are on the pillow (56% up the bed's drawing), eyes closed, zzz; **one duvet per bed is
  drawn over the sleepers** (`duvets()`, the bed's own shapes again, z just above them, no taps) — the two of you are in
  front of all furniture (`ACTOR_Z`), so the bed alone could never cover you.
- **Who sits or lies where rides `hi` and the heartbeat** (`s`, `w`, `seatFrom`): a phone that comes home late sees its
  partner in bed. `HOME_V` 7 — seat numbers moved.
- **Night:** in bed alone, the room dims after 8 s; both in one bed, after 6 s the light goes out (`.hm-bdim`, a hole at
  the window so the moon still shows; drawn by `bedDim`, and put back at once by `renderHouse` — a new day at midnight
  redraws the house and used to wipe it, as it did a room switched off: `lightsRender(true)`, 2026-12-24), 「晚安 🌙」, and 呆呆 goes home to sleep (v-118, asked 2026-12-06): `G.petBed =
  petHome()` sends it to its 宠物屋 in the garden (downstairs too, from 两层小楼's upstairs bed); at the door it goes in and
  fades out (`.hm-phome`), z z z rise over the roof and the door tag says 「💤 呆呆睡着了」(`doorSleep`, `.hm-dsleep`, aria-label ends
  「（在睡觉）」), and the house says 「💤 呆呆回自己的小窝睡觉了」. One gets up: it comes back out. No 宠物屋: it curls up at
  the foot of the bed as before. Its name comes from `API.petName()` (app.js), then `API.pet.name`, then 「小宝贝」.
  Worked out on each phone from shared state; nothing sent. By day nothing dims. Tests: `tools/bed-test.js` (night, pethome).
- **Asleep after you leave:** leaving from bed asleep writes `pos.z` and `pos.zt` (when you lay down). The partner's phone
  draws you asleep there at full strength for 12 h (`Z_KEEP`, `bedRestore`), 「🌙 YY 在睡觉 · 21:52 睡下的」; older, 「上次在
  床上 · 2 天前」. Opened yourself within 12 h, you wake up in bed: a stretch, 「早安」, ☀️ 起床.
- **Tap your sleeping partner:** 🌙 盖被子 / 😘 晚安吻 / 😴 一起睡 (`zMenu`). 盖被子 walks you over, the duvet settles, and a note
  goes in the save (`notes`, ops `note` / `noteseen`, four at most, only the one it is for can clear it); they find
  「CS 22:31 来看过你，给你盖了被子」 next time (`noteCheck`). The function needed no deploy (`norm()` keeps fields).
- **💡 A lamp is its room's switch at night** (`lampAt`, `lightFlip`, `lt` live and in `hi`): the room goes dark but the
  window. Live only; morning clears it. **The upstairs bench is two seats.** Not done: a TV (the 电视柜 has no screen
  drawn), seats on the 秋千 / 摇椅.
- The 坐下 button says what it will do (`sitLabel`): 坐下, 😴 睡觉 at night / 🛌 躺会儿 by day near the bed, ☀️ 起床 in it.

`tools/bed-test.js` (`ONLY=bed,night,away,tuck,note,wake,rules,fit,light`): a real tap lying you down, the head on the
pillow and the duvet over the body, 起床 stepping out, the dimming and lights out with 呆呆, by day nothing, asleep after
leaving (12 h, the time, full strength), the menu and Esc, 盖被子's note, the note found and cleared, waking up, leaving
asleep or awake, the save's rules, 360 / 390 / 844×390, upstairs, reduced motion, the lamp switch.

**Kept fast with the new look** (smooth-test, 4× CPU; the drawing grew from ~230 to ~400 elements and the furniture
from 6–16 shapes a piece to 25–54):
- **The first tap in the house started the sound — 200 ms** (creating the AudioContext; measured on a Mac, unthrottled):
  smooth-test's 「walking + upstairs」 failed on it in the old code too. A tap now starts it only once the house has a
  speaker, computer or piano (`avPiece`); after that it only wakes it.
- **Opening is one stage longer:** app.js opens the house a frame after home.js has run (not in the same task); the
  house's layers come out of `hm-unsized` a frame after the buttons; and **a save that is already on the phone waits
  for the opening's frames** (`loadSave`: while `houseRaf`/`propsRaf`, then two frames) — in demo mode, and with a
  cached save, it was laid out in the first frame with the buttons. Worst opening frame 121 → ~60 ms (LoAF).
- `walls(fi)` is kept per level and `blocked` reads the obstacles of one floor (`obstOf`): a walk asks both tens of
  thousands of times.
- The stairs' 36 rectangles are 4 shapes (the steps never overlap).
- Worst frame-to-frame gap opening Lv3 on a 圣诞 night, new vs the code before T1 taking turns (four runs each):
  new 92 / 96 / 96 / 101 ms, old 81 / 136 / 92 / 108. Both have a rare ~120–135 ms gap with no long task in it (GPU
  painting), so read three runs, never one.

### 🪑 Furniture you use — seats on everything, a tap that does something (2026-12-06, v-116)

Asked with a screenshot of the 双人秋千: 「this can sit and use, help me check all furniture make sure all make it more
real」 — T1's "seats everywhere" and T3's one-offs from the 家 plan, done together.

- **Redrawn in the real look**: 35 of the 37 `DECO` pieces (the speaker and the computer keep theirs). One light from the
  upper right, thin outlines in the piece's own hue, a contact shadow (`SHD`). Gradient ids are document-wide, so each
  piece's own are `hmD<piece>…`. Pieces for two are wide enough for two, since a person is 9 wide: the swing 18, picnic 18,
  parasol 17, café 15.
- **Seats** (`SEAT`): the swing (two of you, swinging), the parasol table and the café table (two chairs that face each
  other, `face`), the picnic mat (two, sitting low), the rocker (one, rocking) and the beanbag (one, and it gives). They join
  the sofas, beds and benches in `G.seats`.
  - Every seat carries its group `g`, its piece `pc` and its slot `k`, and the wire says `pc`/`k` (`seatMsg`, `seatOf`), so
    two phones whose saves are a moment apart still agree on the seat.
  - The other seat of a pair is `mate(i)`, the same group, never `i ± 1`.
  - Two at one piece say so (`TOGETHER`: 一起荡秋千, 面对面坐着, 一起喝咖啡, 一起野餐).
- **A garden piece may stand further forward than anyone walks.** Pieces can go on the lawn in front of the house.
  - The seat is at the nearest place you can stand (`band`), and the lift, and the swing's pivot, make up the difference.
  - Without that, you sat a head above the swing on a laptop, and the old check ("somewhere inside the piece") passed.
  - The check now holds the swing straight down and measures your bottom against its plank.
  - The swing was also drawn shorter than the two of you. Its seat is now at knee height and its bar above your heads.
- **One alone sits in the middle; two sit side by side** (asked the same day: 「if one person sit can make it at center
  then if two then left right」). This applies to the sofa, a bench, the swing and the picnic mat (`PAIR`); the two chairs at a
  table are two seats. It is drawn only (`a.sx` / `a.sy`, eased by `seatSlide`) and worked out on each phone from who sits
  where; where you are (`a.x`) stays the seat, so nothing is sent. One at the swing's side turns about the bar's middle (`--hm-ox`).
- **Getting on and off is a movement** (「when sit and stand like the same place need to make it real like really come down
  from the 秋千」).
  - Sitting down is a hop up onto the seat (`hopUp`).
  - Getting up is a hop down (`hopFrom` / `hopDown`), with the swing's tilt going out of you on the way.
  - Then a step off: forward, or, with no room in front (a swing on the front lawn), out past the piece's edge (`pw`).
    Both phones do the same sum.
  - An empty swing or rocker goes on a few times, smaller each time, and comes to rest (`settle`). Its turning point is
    set outside `.hm-used` for that.
  - Under reduced motion you are simply there.
- **A swing keeps the same time on both phones, and with whoever is on it.**
  - `animSync()` sets each swing and rocker animation's start back to the last whole swing of the wall clock.
  - Two on it swing higher (`hm-swg2`, ±14°).
  - The rider's turn comes after its lift (`rotate` after `translateY`, about `--hm-pv`), so seat and rider turn about the same point.
- **A tap does what the thing does** (`USE`, `useAt`, `useGo`): you walk up to it, then:
  - 许愿池: a wish, once a day, remembered on the phone;
  - 樱花树: petals shaken down, in the season's colour;
  - 风车: it spins;
  - 小鸟屋: a bird comes out;
  - 镜子 / 梳妆台: a sparkle;
  - 衣柜: the doors open;
  - the flowers: smelled, then hearts.

  These travel as `use` {id, k}; the partner's phone checks both.
- **Switches** (`sw`): the fireplace, the desk lamp, the wall shelf's candle, the mushroom lamp and both strings of lights.
  - They come on by themselves at night; a tap flips one for both phones (`sw` live, also carried in `hi`).
  - Day turning to night, or night to day, resets them.
- **The TV** (`hm_b_tv`): a tap goes to the next channel (海底世界, 动画片, 烟花, then off), sent as `tvs` and carried in `hi`.
- **Things that happen by themselves.** A bird visits the birdhouse in seeded 40 s slots, by day, the same on both phones,
  with nothing sent. The sakura follows the year: blossom in spring, green in summer, orange in autumn, bare with snow in
  winter (`hm-s-<season>` on the scene).
- **A pot's tap zone gives way** to a seat, or a piece you can use, that stands in front of it. A tap on the swing's
  plank had opened the pot behind it: the pot's generous zone (beside it, the flower above it) was checked first.
- Nothing moves under reduced motion. `HOME_V` is 8.

Found on the way: §1.1 again. The sakura's blossom layers were classes `b0`–`b3`, and home-test's own-classes check caught
them; they are `hm-dz-u-b0…` now.

`tools/furniture-test.js` (`ONLY=art,seats,swing,onoff,rock,chairs,use,sw,tv,season,reduce,fit`) covers:
- every piece drawing, with no thick sticker outlines round filled shapes;
- a seat on everything you can sit on;
- a real tap sitting you on the swing, and the seat and you swinging together, on the clock;
- in the middle alone, side by side for two (swing and sofa), a chair staying a chair, a hop on, a hop down and a step off,
  sliding back to the middle, the empty swing settling, reduced motion (`onoff`);
- YY joining by piece and slot, a higher arc for two, and getting off;
- the rocker and the beanbag;
- two chairs facing each other;
- every tap action, and junk on the wire ignored;
- the switches and the TV, followed on the partner's phone;
- the sakura through the year;
- reduced motion;
- your bottom on the plank at 390, 844×390 and 1280, in both themes.

### Progress that follows you to every device (game-save 'play')

Asked for the same day: 「make sure the changes got store the data, mean device
sync」. The house was already one save; the games were not — 一起回家's levels,
stars and best times, the levels that had paid, and 接零食 / 翻牌 records lived
only on the phone that played them, so an iPad started from nothing and could pay
a level a second time.

- `Prog` (app.js) keeps one save per person (`game-save`, game `play`, slot
  `char1`/`char2`; the function refuses a write to the partner's slot, 403). It
  merges what the phone has with what is saved — the most levels open, every
  star either device got, the fastest time, the most hearts, every level paid,
  the better record — writes that back to the phone's own keys (which the games
  already read) and saves it. The merge never loses anything, so a write refused
  because another device saved first just merges again.
- **When:** opening 小游戏 (the list redraws if another device had more), before
  一起回家 loads its save (at most 1.5 s, then it opens anyway), after a level
  pays, after a record, and when 一起回家 closes. Demo mode has one phone and
  doesn't sync.
- **The phone's copy is read AFTER the network wait**, and written back in the
  same breath. The first version read it before the wait, so a level cleared
  while the save was on its way was overwritten by the older copy — found by the
  two-device test. A sync asked for while one is running runs again after it.
- Postgres stores JSON keys in its own order: compare records field by field.

`tools/home-test.js`, `tools/home-live-test.js`, `tools/sync-live-test.js` (one
person, a phone and an iPad), `supabase/test-games.mjs`; `smooth-test.js` walks
the Lv3 house on a 圣诞 night.

## 7.215 ⏱ Anything published at module load runs BEFORE login

`refreshWeather()` is called at module level, which is *before* a session
exists — so `publishWeather` saw `S.usingSN === false` and returned every
single time. The next attempt was 20 minutes later, so anyone who used the app
for less than that **never published their weather at all** and their partner's
card stayed empty forever. It looked like a sync bug; it was an ordering bug.

- Hold the value (`_wxPending`) instead of dropping it, and **flush on login** —
  from *both* paths: fresh sign-in and resumed session.
- Anything else computed at module load and pushed to the server has the same
  hazard. Check when it actually runs relative to `S.usingSN = true`.

**And show your own side.** The card used to hide entirely until the partner
reported, so "it says rain but it isn't raining" had nowhere to be checked. It
now reads 「你这边 晴 · YY那边 下雨」, or 「YY 还没打开过」 — the state is
visible instead of mysterious.

---

## 7.225 🌧 Trust millimetres, not the weather code

"No rain here but the app shows rain" had **two** causes, and the code-only
mapping was the bigger one. Measured live in Singapore at the same moment:

| | code | precipitation |
|---|---|---|
| 市中心 | 53 | **0.2 mm** |
| 榜鹅 | 51 | **0.1 mm** |
| 樟宜 | 51 | **0.1 mm** |
| 裕廊 | 3 | 0.0 mm |

Codes 51–53 are *light drizzle* — 0.1mm/h is a mist you would not call rain —
and the old `c >= 51 → 'rain'` drew a full downpour for all three. `weatherKind`
now takes `precipitation` and needs **≥ 0.3 mm/h** before it draws rain;
anything below is overcast. Thunder and snow still trust the code alone,
because you don't need a threshold to know it's thundering. With no reading at
all it falls back to the code rather than showing nothing.

The second cause is genuine location spread — 裕廊 was dry while 市中心
drizzled — which is what 设置 › 天气 › 用精确位置 is for.

---

## 7.226 ☀️🌙 A weather condition is not a time of day either

Reported at 23:15: 「你这边 ☀️ 晴」 with the whole app in its night palette.
Checked against the source — Open-Meteo said `weather_code 0`, `cloud_cover
17%`, so **晴 was faithful**; iOS said "Partly Cloudy" only because its provider
labels 17% cloud differently. Providers disagreeing is §7.22, not a bug.

The bug was the **icon**. Exactly the §7.23 trap one layer over: a sun means
midday, and no weather code implies a time of day.

- Only `clear` gets a night variant (🌙). Rain, thunder, snow and fog read fine
  in the dark; a bare cloud is time-neutral. Don't invent variants you don't need.
- The **word** stays 晴 — Chinese forecasts say 晴 around the clock. Change the
  glyph, not the vocabulary.
- Day/night comes from Open-Meteo's **`is_day`** for the queried point, which
  beats a clock: it is right near the poles and across DST. Ask for it in the
  same call — it is free.
- **Never cache day/night with the reading.** The 20-minute weather cache
  outlives sunset; a cached `is_day` would leave a sun up after dark.
- The partner's icon uses **their** daylight, not yours. `wx_*` now carries
  `d`, and payloads written before it fall back to the hour they published.
  A couple in different time zones must be able to show 🌙 and ☀️ on one card.

---

## 7.22 🌧 Weather accuracy is a user choice, not a default

"It says raining but it isn't here" was **not** a bug — Open-Meteo genuinely
reported code 81 (阵雨) for Singapore. The problem is that a *city* coordinate
cannot answer "is it raining at my window": Singapore showers are hyper-local,
pouring in one district and dry two streets away.

There is no correct default, so 设置 › 天气 offers all three:
`跟着城市` (no prompt, city-level), `用精确位置` (asks once, accurate to the
block), `关掉天气`. Precise coordinates are rounded to **2 decimals ≈ 1km** and
cached 7 days — enough for weather, deliberately not a home address sitting in
localStorage. Refusing the prompt silently falls back to city; `off` doesn't
even call the service.

**Two test-harness traps worth remembering**, both of which made a working
feature look broken:
- A mocked cross-origin response **needs `access-control-allow-origin`**, or
  the browser rejects it before the app sees it.
- `navigator.geolocation` is read-only; plain assignment is silently ignored.
  Use `Object.defineProperty`.

And when verifying couple-scoped data by hand: partners are linked by
**`pairCode`**, not by passing `matchId`. Getting that wrong creates two
separate couples and makes perfectly good sync look broken.

---

## 7.24 🔄 Live sync: adaptive, never a fixed fast poll

Measured against the real instance: a `/config` poll is **322 bytes but takes
~1.1s** (worst seen 3.5s), and 30 back-to-back polls all succeeded — so the
limit is latency and battery, not bandwidth or rate limiting. True "instant"
does not exist here; a couple of seconds is the floor.

So the cadence adapts instead of being fast all the time:

| when | gap |
|---|---|
| 60s after any change or edit | 4s |
| next 3 min | 12s |
| idle after that | 30s |

A quiet hour costs ~120 requests (**cheaper** than the old fixed 20s poll at
180); a busy hour ~252, against 900 for naive 4s polling. Backgrounded tabs
poll not at all, and returning to the app polls immediately rather than
waiting out the gap.

**The bigger win was not the interval.** Detecting a change only raised a
banner the user had to notice and tap, so the *perceived* delay was however
long that took. It now applies silently when you are merely looking, and only
asks when you could lose work — a piece selected, or the shop open
(`_roomBusyEditing`). Pulling the room out from under someone mid-arrangement
would be hostile; doing it while they watch is the magic bit.

Use a self-rescheduling `setTimeout`, not `setInterval`, so the gap can change
between ticks.

---

## 7.245 🪑 Depth comes from POSITION, not a layer number

A table placed after a fish tank painted in front of it, because render order
was array order. The fix is not a hidden z-field: **the lower down the room a
piece sits, the nearer it is**, exactly like a real room. Sort by `y`, put wall
pieces behind every floor piece, break ties on placement order, and write the
result into `z-index` so the DOM order never shuffles under the drag handlers
(they key off `data-i`).

Costs **nothing** to store — `y` is already in the blob.

> Note `fishtank` is a **floor** piece despite usually being placed high; the
> wall/floor rule alone would not have fixed the reported case. Depth-by-y did.

### …but a MANUAL control may not move anything

The ⬆️⬇️ buttons originally honoured "one source of truth" by nudging `y` just
past the neighbouring piece. That is a defensible rule and a **user-visible
bug**: pressing ⬇️ slid the table four percent up the floor, reported with two
screenshots a minute apart. A control labelled 「放到最后面」 must change the
stacking and *nothing else*.

So automatic depth still comes from `y`, but a manual re-stack writes a small
explicit `z` that sorts ahead of it. It is optional and defaults to 0, so it
costs 2–3 characters and **only for pieces actually re-stacked** — a fully
furnished room went 651 → 654 of the 1000 (§4.5).

- `z` must be in `_roomSig()`, or a partner's re-stack never syncs.
- `parseEquipped` defaults it to 0, so blobs saved before `z` existed load
  unchanged — assert that, and assert the pose (`x/y/s`) is byte-identical
  across a layer change. `regression_reported.js #14` is that guard.

## 7.247 📐 Clamp the piece, not the anchor

`DRAG_BOUNDS` pinned x to 8–92 — but the anchor is the bottom-**centre**
(`translate(-50%,-100%)`), so that number says nothing about where the edges
land. Three separate symptoms, one cause:

- a bed dragged right and grown to 180% hung out of the room, and `.pet-room`
  is `overflow:hidden`, so it was **sliced off** rather than merely overhanging;
- `placeDecor` staggers new pieces on a fixed `14 + (n%5)*18` grid that knows
  nothing about width, so a sofa bought into the x=14 slot was clipped the
  moment it appeared;
- the starter `sofa_blue` sat at x=84 and was clipped on a 390px phone from the
  very first boot. Wide screens were fine, which is why nobody saw it.

`_pieceBounds(idx)` measures the rendered element and derives per-piece limits;
`_clampToRoom(idx)` nudges it back. Called from drag, from `resizeDecor` **after
the render** (the new bound depends on the size it just became), and from
`placeDecor`. It is also *more* generous than the flat margin: a narrow lamp may
now sit closer to the wall than 8% allowed.

> **Do not clamp on load.** Bounds are a share of the room, and the room is
> 362px on a phone but 560px on a laptop — a load-time clamp would let whichever
> device opened the room last quietly rewrite the other's layout. Clamping only
> on a deliberate edit keeps it conservative in the safe direction: coordinates
> that fit the narrowest screen that touched them fit everywhere.

## 7.249 👆 Only what is drawn takes a tap — and new pieces land where they can be seen

Reported 2026-10-07 with a screenshot: a 毛线篮 just bought showed only its
two needles above 呆呆's head and could not be picked up. Two causes, both
the §1.2 shape again:

- **The placement grid sent every fifth floor piece to x=50** — the pet's
  column. `_freeSpot()` now measures: it tries a short list of spots and takes
  the first that nothing covers, else the least-covered one. Being HIDDEN (by
  the pet's drawn body, the bubble, or a piece in front by `_stackOrder` —
  including 置前/置后 `z`) costs four to ten times more than covering a piece
  behind; the window costs a little. Measure the pet by `.pet-body`/`.pet-head`,
  not its box: the box is mostly air, and counting it pushed a 兔子灯 straight
  behind a table instead.
- **The pet's whole box took taps**, empty corners included, and it sits
  above the furniture. `.pet-stage` is now `pointer-events: none` with only its
  drawn shapes hit-testable (minus its ground shadow); the click still bubbles
  to `onclick`. The speech bubble and the rug took taps too and no longer do.

A piece already hidden comes back by 收起 then 摆进小窝 in the shop — it lands
on a free spot. `tools/room-test.js` replays the report (0% of the basket was
tappable before, half after), the drag out, the pet still reacting to a poke,
re-placing at 360/390/820, and a room filled one piece at a time; `ROOM=` a
saved layout replays a real room (never commit one).

## 7.248 🚫 A control that cannot do anything must look like it

置前/置后 stayed enabled for a lone piece, and for one already at the front of
its group. Pressing them did nothing visible while still writing `z = max+1`,
so the saved blob grew for no reason (§4.5 budget).

`_stackOrder()` is now the single comparator shared by the renderer, the action
and the buttons' `disabled` state. Three copies of that rule would drift, and a
greyed button that still works — or a live one that does nothing — is worse than
either behaviour on its own. `layerDecor` re-checks the rank as a backstop.

## 7.246 🔔 A cached count has to be told when it changes

Opening a letter set `opened` on the in-memory object, re-rendered the letter
*list*, and saved to ServiceNow — but never re-rendered the **home card**, so
「1 封未拆」 stayed after reading it. `S.letters` is cached deliberately (§5),
which means nothing refetches to correct it.

Any derived badge over cached data must be re-rendered by every action that
changes the underlying value: `renderLetterBanner()` now runs on open, on send,
on delete, and on leaving the letters page.

---

## 7.25 🖥 Wide screens: cap the canvas, scale the contents

`.pet-page` is `position:fixed; inset:0` and `.pet-room` was `flex:1`, so on a
laptop the room stretched to ~1250px — while `--pet-h` stayed a hardcoded
154px. The pet went from **36% of the room width on a phone to 8% on a wide
screen**, and the furniture read as specks scattered along a thin strip.

Two separate mistakes, both worth remembering:

1. **A flexible container needs a max-width.** The room is a diorama, not a
   wall: `width: calc(100% - 28px); max-width: 560px` (640px ≥900px),
   `margin-inline: auto`, and the topbar/panel pinned to the same column.
2. **`.pet-stage` was hardcoded `132×154px`** even though every piece of
   furniture is sized off `--pet-h`. The thing everything else is measured
   *against* wasn't participating in the scale, so widening the room could
   never have helped. It is now `height: var(--pet-h)`.

`responsive_test.js` asserts the room stays ≤660px, centred, with the pet at
25–45% of its width at 390/820/1280.

---

## 7.36 🧭 首页 · 积分 · ＋ · 一起 · 商店 — where everything lives

Asked for 2026-11-25: 「the main page looks so messy … improve the system design
for the navigation and user view」. A plan page with a clickable phone was
approved with 「the theme dun change, just the card and the idea for the
navigation button」, and after the first build 「the design can use back
previous suggest design」 — the couple's card at the top, as the plan drew it.
The look (colours, sky, clay portraits, 新外观) is the same; what moved is
where things live. Home went from 3013px (3.6 screens at 390×844) to 1176px.

| page | what is on it |
|---|---|
| 🏠 首页 | the title row; **one card for the two of you** (both portraits, the days together in the middle, weather and the mode switch underneath); 今天; 本月; 常用记分 |
| 📊 积分 | 本月 (whose points, the score card, every score, 本月记录) · 历史 · 奖惩表 — panes in the page, not sheets |
| ＋ | the 记一笔 sheet (新外观) or the 自定义记分 form (经典), from any page |
| 💞 一起 | 我们的家, 小窝 + 共同目标, 小游戏, 情书, 我们的时光 |
| 🛒 商店 | the shop page, with the bar raised above it |

⚙️ 设置 is the top-right button on every page. The pages are `section.app-tab`
inside `#app`; `_setTab()` shows one, marks its button `aria-current`, keeps
each page's scroll (tapping the page you are on goes to its top) and stamps
`html[data-tab]`. **The old names still work**: `nav('tables')`/`showTables()`
open 积分 › 奖惩表, `nav('history')`/`showHistory()` 积分 › 历史, `nav('settings')`
the ⚙️ — the tests and the films call them.

- **今天 lists only what is still to do, each with its own button**: 签到 (one
  tap checks in, no calendar first), an older month left open (去结算), the
  garden (home.js's own `grow()`, never a second copy), a letter sealed for
  you, a game not played today. Done things fold into ✓ chips (each opens its
  place); nothing left says 「今天都做完了」. The 签到 row and the 本月 card follow
  the whose-points switch, like the calendar they open (§6); letters and games
  are about the login, `_me()`.
- **本月 is the score card in one line** — same number, same percent, same
  status (`_progressStatus`, shared, with the `#status-gap` id stripped so the
  page never holds two).
- **常用记分: the four used most this month, shown in the grid's own order**, so
  a tile never moves under the next tap. Fewer than four used → the smallest 加分.
- **The couple's card is the hero (`.together-hero.duo-card`).** The portraits
  sit on its sides at 76px (62 under 360, 84 over 400) with the crowns still on
  their heads (sized in % of the portrait); the days are `.th-mid`, the one part
  that opens 我们的时光 — a tap on a portrait still picks whose points. The
  milestone is two `nowrap` halves, so a narrow card breaks between them.
- **The sky had to move, not go.** The card took the open strip where the sun
  and the moon lived, so on 首页 they sit in the title row (scaled, the real
  moon phase untouched); on 积分 and 一起 they and the festival layer are hidden —
  they sat behind the segmented control and the ⚙️. On a fireworks night the
  card turns see-through (`:has(.sky-bg .fw-canvas)`, night only), and **sky
  taps** count on the card's open edges and in the gaps between cards
  (`.app-tab` itself) as well as the title row (§7.235).
- **商店 is a page, the bar stays.** `html.shop-on` lifts the bar to 92 over the
  shop page (90), pads the shop's list to end above it, and ‹ 返回 goes back to
  the page you came from. **`#modal-add` is z 96**: ＋ in 经典 opened the form
  *behind* the shop page — nav-test found it on its first run (§1.3 again).
- **Every door is one tap from anywhere.** Nothing that used to be on 首页 was
  removed; 一起's tiles each say what waits there (the garden's pots, a badge
  for a sealed letter, 今天还能拿分).

`tools/nav-test.js` (`ONLY=…`, `LOOK=classic`): the bar in order and in both
looks, every page and pane, 今天's rows and buttons (both partners), 本月 = the
score card, the four tiles, each 一起 tile opening its place, the shop under
the bar, ＋ on top from every page, 320–1280 by day and night with nothing
under the bar or off the side, keyboard, reduced motion, and HTML_V = the meta.

## 7.37 🏎️ 卡丁车 · 💣 烟花炸弹 — a page of their own, in a frame

Shipped 2026-11-27 after a try-out the user played through many rounds (UX, phone
controls held either way up, laptop fit, a more real world, more maps, two full
test passes) and then 「yes push」: one phone (two face to face, or one against 闷闷 /
with the computer as the partner). **Each on their own phone** followed on 2026-11-28
when asked 「can both user play at the same time?」 → 「need to split it two device」
(below).

- **They live in `kartbomb.html`, opened in a frame** (`body > .kb-root iframe`,
  z 150, safe-area insets), not as a script in app.js. It is ~340 KB of canvas game
  whose class and id names are short and global (`.panel`, `.opt`, `.note`, `#msg`,
  `#hud`, `.pb`) — inside the app's one stylesheet that is §1.1 waiting to happen
  forty times. A page of its own keeps every name out, and keeps the page the same
  file the try-out tested. It loads as `kartbomb.html?v=APP_VERSION`, so a deploy
  reaches the next open, and it carries all its CSS inline, so there is no
  stale-HTML split to guard (§7.27).
- **Same origin is what makes it work.** The frame reads `window.parent.__kbHost`
  and may use the phone's motion (`allow="accelerometer; gyroscope"`), so **倾斜
  steering works in the app** where the try-out inside the Claude app could not.
  `EMBEDDED` means a *cross-origin* frame only (that viewer): there 倾斜 is greyed
  out and says to play it in the app. Anywhere else a tilt start that gets nothing
  (a laptop, a refused iPhone prompt) falls back to 按钮 and says this device gave
  none (`TILT_WHY`) — the first version told an in-app laptop to "play it in the app".
- **Which way is right comes from the phone, not the screen.** Reported from an iPhone the
  day it shipped: 「can turn right only, can't turn left」. Tilt read the sideways lean
  along the axis the *screen* said was across — and held sideways with the screen
  still upright (rotation lock, which most iPhones have on; or a screen reporting the
  wrong way round) that axis is the one a wheel turn changes as a cosine: both
  directions read as "right" (top on the left) or both as "left". `Tilt.center()` now
  takes down across the phone's own face as it is held (during the countdown, or a tap
  on the wheel) and right as a quarter turn from it; the screen's angle is used only
  when the phone lies nearly flat. kartbomb-test U3 puts it through real holds — gravity
  from how the phone is held, turned into the beta / gamma it would report — sideways
  both ways with the screen turned or not, the screen saying the wrong way, upright,
  almost flat. The old test set the screen angle to match the hold, so it could never
  see this (§7.15's lesson again: a test that shares the code's assumption proves nothing).
- **`window.__kbHost`** — `{ me, names, pay(game, key, detail), sync(), close() }`,
  set by `openKB()` and cleared by `closeKB()`. `me` is `_me()` (§6): the game never
  asks 「我是 CS/YY」 (`.who` hidden) and drives the holder's kart. `names` are the
  couple's names from 设置.
- **Points: `TOGETHER.kart` / `TOGETHER.bomb`, through `_cgPay`** like 一起回家 —
  key `K:<track>` for the first 1st place in an ordinary race, `C:<cup>` for the
  first time champion of 樱花杯 / 云朵杯, `B:<maze>` for the first clear of a maze;
  ≤ +3 a day per game; the result card says +1, 已经拿过 or 拿满 (`.paid`). 影子赛,
  对战 and wins by the partner's kart pay nothing. The paid keys sync with Prog's
  `paid` like every TOGETHER game. No server rule, so §7.32's warning stands.
- **Records follow you; ghosts don't.** The page writes `kb_prog_<cs|yy>` and calls
  `sync()`; Prog carries it as `kb` (`mergeKb`: the better place, the faster time,
  more stars, a cup won anywhere). 影子赛 ghosts (`kb_ghost_<track>_<who>`) stay on
  the phone that raced them: a lap of positions per track, nine tracks, against
  game-save's 16 KB — syncing them needs a function change first.
- **Day and night come from the app**, not the OS: the frame mirrors the parent's
  `data-theme` (a MutationObserver), because 设置's mode can differ from the system's.
- **A way out before anything starts** (asked 2026-11-28: 「make sure got button to exit
  before start」). Every start card has a ✕ in its corner (`.pclose`, sticky: 卡丁车's
  two-person card is taller than a phone, and its bottom 返回 was below the fold) as well
  as 返回 at the bottom; on the partner's question the ✕ is 不比了 / 不玩了 and the host is
  told; the waiting cards have 不等了 / 先不了; while counting down, the ✕ at the top closes
  it; Esc on a laptop. kartbomb-test `exit` taps every one, the ✕ again after scrolling the
  card to its end.
- **One game per open** (`?game=kart|bomb`): the other card is hidden and the card's
  own title is visually hidden (`.kb-sr`; it still labels the card) so the title is
  not said twice. ✕ (`.pgx`) and Esc on the menu go back; inside a race or a maze
  Esc still pauses — the game's own ⏸ and 回到菜单 lead out.
- `game-cover` (§7.32) lists `.kb-root` in `_gameCover` and in `_GC_KEEP`,
  so the app behind holds still while a game is up.
- The result card's +1 line is a fixed dark green on the game's fixed cream card
  (§7.3: a theme token on a fixed-colour surface is wrong); `#2F9E6B` was 3.4:1.
- **The app's song waits while a game is open** (both have their own music): `openKB`
  pauses `#bg-audio` if it was playing and `closeKB` starts it again; the saved 🎵
  setting is never touched, and a song that was off stays off.
- **The computer partner** (someone playing alone gets one) clears a maze with a
  second computer 65–100% of the time — 游乐园 hardest, 花园 and 星空 every time —
  and nearly every heart it loses is to a monster, not a firework: it only thinks
  again when it reaches the square it set off for. Turning back mid-step when a
  monster closes in was tried: 30 runs looked like a gain, 60 showed none (花园
  54→55, 雪地 48→49, 糖果屋 46→42, 游乐园 38→39), so it was not shipped. **Measure
  a change to the computer over ≥ 60 runs per maze**; 30 is inside the noise.
  The suite's "every maze can be beaten" check was "2 wins of 3", which failed a
  third of full runs on perfectly beatable mazes; it is "2 wins within 8 tries".

### 👆 Fingers on the controls, and the maze on an upright phone (2026-11-29)

Reported from an iPhone with a screenshot — the 摇杆's knob stuck up-left, CS pressed into the corner, a minute in:
「Got bug the button movement issue, help me deep checking and fix it」, and 「can improve the graphics design?」.
Reproduced with real fingers (Chrome's touch protocol: several at once, each lifted on its own), old file against new:

| | before | after |
|---|---|---|
| a lift the page never hears (a system gesture, a banner, the screenshot itself) | the stick kept going its last way and **ignored every new touch** (`if (pid !== null) return`) | the next touch on it takes over |
| the screen changes size under a thumb (Safari's bar, a call banner, turning the phone) | `resize` redrew the pad, the old stick's lift went nowhere, **you walked on for ever** | nothing is redrawn while a finger is down (`padStale`); after the lift it is |
| a long push right, then the thumb up | still right: the stick measured from where the thumb first came down | it follows the thumb past its reach, so turning is a short move |
| 💥 whose lift was lost | the next tap placed nothing (`s.bomb` was still 1) | a press is a press |

- **Only a lift ends a hold** (`HELD`, `grab`, `letGo`): pointerup / pointercancel, heard by the control or at the
  document (capture phase); never `lostpointercapture`. Lifting every finger (`touchend` with no `touches` left) lets
  go of everything, and so does the page going to the background (`visibilitychange`, `blur`, `pagehide`). Every
  control — stick, 方向键, ◀ ▶, the steering bar, the round buttons — goes through it.
- **The stick**: a thumb on the ring answers at once (the side you touch is the way you go); elsewhere in its corner
  the ring comes to the thumb; past its reach (`STICK_MAX` 40 px) it follows; at a diagonal the way you are going holds
  until the other axis is 1.25× bigger, so a wobbling thumb doesn't flicker between two.
- **The maze upright on a phone** was width-bound: 13 squares across, rows at 0.8, and the lower third of the screen
  lawn. Now the rows grow toward square (`lay.rdr`, ≤ 1, `bombSprites(PL, cs, rdr)`) and, when the squares would be
  under 40 px, the hedge round the edge may run 0.6 of a column off each side — it is only a wall. 390×760: squares
  30 → 33 px, the board 301 → 404 px tall. Every square you can walk on stays on the screen (kartbomb-test `devices`
  and `layout` measure columns 1–11, not the hedge).
- **The HUD upright is two rows**: what to do and the time between the corner buttons; your partner, 📷 and 💞 under
  them across the whole width (`.hr1`, `.hr2` — a flex item doesn't grow from negative margins: `flex-basis` does it).
- **The look**: 💥 is a warm round sweet you can't miss, the pet a white glass button, the stick a lit ring with a ball
  in your colour; the light comes from the sun on the right (highlights on the right of the tops, shadows down and to
  the left); boxes cast a shadow too (drawn each frame — they burn — from one cached picture, `S.cshadow`); glints
  drift across the water.

`tools/kartbomb-test.js` `touch` replays every row of the table and more (the ring answering at once, the ring coming
to the thumb, the diagonal holding, 💥 tapped while walking, the page hidden mid-touch, 方向键 taking over, the board
upright: bigger, all on screen, between the HUD and the controls).

### 📐 Edge to edge, and walking that never hitches (2026-11-29, later)

Two more reports the same day: a screenshot of 卡丁车 held sideways — 「The screen not full」 — and 「for the 炸弹game help
improve the movement experience and make it more smooth and also make it full screen when horizontal, do deep testing」.

- **The frame reaches every edge.** `openKB` used to inset the frame by the phone's safe areas, because inside a frame
  an iPhone reports none (env() is 0) — which left bands of the app's background round the game (left, right and
  bottom when held sideways). Now the frame is `inset: 0`; the app measures the safe areas with a probe of its own
  (`.kb-safe`, padding = env(safe-area-inset-*)) and writes them onto the game page's root as `--sat --sar --sab --sal`
  (again on resize / orientationchange, then a resize inside, so it lays out again). Every safe-area rule in
  kartbomb.html is `var(--sa?, env(safe-area-inset-?, 0px))`, so the page opened by itself still uses env(). `readSafe()`
  turns them into `SAFE` for what the canvas draws: 卡丁车's item box, place and map (`hudView`, `G.hudBox` for the
  tests) and the maze's room for the controls (`reserveBomb`). The face-to-face half is turned round, so inside `.flip`
  its foot (`--sab`) is the top's inset.
- **The maze on its side fills the height.** It was width-bound by bands of 190 px for the controls and rows of 0.8.
  Now the bands are the controls' own (`max(150, notch + 118)`), the walls round the edge run under the HUD, off the
  bottom and under the bands (they are only walls), the walkable rows 1–9 start 0.45 of a square under the HUD (a
  character stands taller than its square) and end above the home bar, and the rows flatten (≥ 0.66) only if that
  makes the squares bigger. 852×393 with a notch: squares 32 → 42 px. The HUD on its side is one row: hearts as a
  number, the goal, 📷, 💞 and the time in one chip — a second row covered you at your starting square.
- **Nothing stops your walking.** Every cloud popped (45 ms), hit taken (60 ms) or chain (70 ms) ran
  `if (G.freeze > 0) return` — the whole game held, your walking with it: up to 15 frames in 60 standing still while
  clouds popped. The punch is the shake now.
- **Corners are rounded** (`CORNER` 0.22, players only, not sliding on ice): blocked straight ahead in your lane, but
  the next lane over — the side you already lean toward by a fifth of a square or more — open beside you and ahead:
  you slide into it and go. Standing in the middle of a blocked lane, nothing moves you sideways.
- **A clear diagonal turns at the first opening.** With two ways wished at once the way across your last move is tried
  first — but only when the wish is really diagonal (`IN.diag` ≥ 0.75, ~37°, or two keys). A first version did it for
  any secondary way and a thumb wobbling 20–30° wandered into side gaps: the wobbly-thumb route got 6% slower.
- **The walk eases** in and out (`_wa`), turning round is a flip through the middle (`_fx`), a little dust at the feet
  — on the game's own clock (`G.t`), not the wall clock: it stops while paused, and the tests (frames drawn back to back)
  see it at all.

kartbomb-test `move` (on the real physics, a 60th of a second at a time: no frame without movement while clouds pop, a
corner rounded, none in the middle of a lane, a clear diagonal at the first opening, the flip, the walk easing out, a
19-square route with a thumb wobbling up to 28° — reached, no frame stuck) and `full` (an iPhone 15's safe areas given
as the app would, sideways and upright: buttons clear, every walkable square in sight and clear of the HUD, controls and
notch, one HUD row, squares ≥ 38 sideways, 卡丁车's words clear). The old file fails four of `move` (15 frames in 60 still,
no corner, no flip, no easing). kartbomb-app-test checks the frame fills the screen and the safe areas reach the game,
sideways and turned.

### 🫳 左半屏 — the whole left half walks you (2026-11-29, later still)

Asked: 「For the button can hide and for the left side is for movement then user will not based on the button location
to click it」. 走路 has three ways now — **左半屏** (the default), 摇杆, 方向键:

- **左半屏** (`BSET.walk = 'half'`, `halfZone`): the whole left half of the screen below the corner buttons
  (`top: SAFE.t + 54`) is the stick — over the maze too. Nothing is on show until a thumb comes down; then a light ring
  (no blur over the maze) appears under it and follows it, and fades when it lifts. The right half is the buttons'
  (💥 and the pet stay visible: you do aim at those). Two people on one phone: a half each.
- **A phone that had 摇杆 moved to 左半屏 once** (`BSET.v2`): it is the same stick without aiming at a ring. 方向键
  stays as chosen; a phone that never chose starts on 左半屏. The visible ring (摇杆) is still there for whoever wants it.
- `stickWalk()` is "a stick of either kind" (the room the maze keeps, the hints); on the ring you can see, a touch on it
  answers at once; in 左半屏 there is no ring to touch, so it always comes to the thumb.
- The pad only cancels a touch the browser lets it (`e.cancelable`): one that can no longer be cancelled got a console
  warning for trying.
- **A tip about half the screen must point at something.** The first-play tip points at the top edge of what it labels
  — for a zone that is half the screen that was the corner buttons (two people upright: off the top). The ring now
  RESTS where the 摇杆 ring stood, bottom-left under a resting thumb (`data-hx/hy`, kept 70 px off the edges: it pulses),
  shows faintly while the tip points at it (`.jz-hint`, gone at the first touch), and after a lift fades where the thumb
  was instead of jumping back. A tip that would still land in the top bar goes under its button (`.coach.under`; two
  people on its side had 「放烟花」 on the ✕). A phone that had seen the tips gets them once more (`kb_coach_bomb` → 1 in
  the `v2` step): walking works differently now.

kartbomb-test `touch`: the setting (摇杆 → 左半屏 once, 方向键 kept, new → 左半屏; the tips once more), the first game's
tip and its faint ring, the card, the zone (the left half, nothing on show after the first touch), a thumb over the
maze, at the bottom corner and near the middle walking with a ring that shows and hides, the right half not walking,
💥 tapped with the other thumb while walking, the ✕ still the ✕, and the tips in all four layouts (one / two people,
upright / sideways): on the screen, apart, none over ✕ ⏸ 🔊.

### 🧸 The maze in 3D, and a frame that costs a fifth (2026-11-29, night)

Three asks the same evening: 「make it more 3D and real, not the character like 2D when move around」, 「when the horizontal
screen from mobile, the button very hard to click and not so smooth」 and 「make it more real like new mario version」.

**Smooth first** — measured with a CPU-drawn canvas (`--disable-accelerated-2d-canvas`, §7.33's stand-in for Safari) and
the CPU slowed 4×: 20 fps sideways, 28 upright. Painting one frame cost 10.7 ms sideways, 6.1 upright (no throttling;
`render` + a forced paint, fastest fifth of 80). The JavaScript was ~2 ms of it; the rest was pixels:

- **The vignette was a full-screen radial gradient painted into the canvas every frame** (it breathes with the music).
  It is a CSS layer now (`#vig`, and the hit flash `#flash`); the breathing is its opacity. That alone was most of it —
  一起回家 had moved its vignette out for the same reason (§7.33), and this game never did.
- **A block put down a fraction of a pixel off is resampled.** Sideways a row is 34.09 px deep, so every block landed
  off the pixel grid; upright rows are 33 px exactly — which is why sideways was the slow one (~18 ms of blocks alone
  under load). `blit()` puts a picture made at the screen's sharpness on whole device pixels (`snapPx`), and the shake
  moves by whole pixels too.
- **SVG pictures were rasterized every frame** (the pets, the clouds, 闷闷, the turtle — at a size that changes with each
  bob). `rastImg()` makes each a bitmap once per size.
- The canvas is opaque (`alpha: false`; every frame paints it all, sky first) and the background is the screen's own size,
  so it is copied, never blended. No frosted glass (`backdrop-filter`) over the moving canvas: an iPhone re-blurs it every
  frame, and the buttons under it are nearly opaque anyway.

Now 2.0 ms sideways and 1.2 upright; 60 fps both ways up on the same 4× CPU-canvas test, 55–60 in every maze with
fireworks going off non-stop.

**卡丁车 had the same faults and worse: 9–11 fps sideways on that test, every track** (the suite's frame-rate check passed
at 60 only because it uses a GPU canvas — and because it put every kart on the computer, which ends the race at once, so it
measured the end screen; a race needs a bot driving the human kart). A frame cost 25 ms. Done now:
- its **vignette** was a full-view radial gradient every frame too (4.2 ms): it now leaves out its clear middle
  (`fill('evenodd')` round a disc), 60% fewer pixels. Kept in the canvas: a CSS layer would dim the HUD drawn over it;
- **drivers, 闷闷 and the pets at the start** were SVG rasterized at a new size every frame (they come nearer): bitmaps
  per 12% size step (`sizeStep`, `rastImg`);
- the **race clock** was a cached text picture made — and thrown away — every frame (`measureText` 3.6% of a race): it is
  drawn straight (`textLive`);
- **adaptive resolution** (`RES`, `resWatch`): a game that averages over 22 ms a frame for a second of play draws its canvas
  at 1.6, then 1.3 of the screen's pixels (the GPU scales it up), per game (the race is far heavier than the maze), only
  downward, kept for the visit; at 1.5 or less the sun's glare is left out. A fast phone never sees it.
Mid-race on the slow test that is 8 → 17–23 fps. Still not 60: what is left is spread over the scenery list (~4.5 ms at
1.3×), stretching the road buffer (~2.6) and the sky and fog gradients (~2.4). Next: the HUD on a canvas of its own at full
sharpness so the world can go lower, the sky as a cached copy, the fog baked into the far strip and the road rows.

**Names over your heads** (two on a phone, or the computer's) went up into the top bar from the top row on its side: a name
that would reach it (`hudBottom()`, measured once per size) goes under the feet — and every name is drawn after all the blocks
(`G.names`): under the feet, the next row's blocks covered it, which only the live site's screenshot showed.

**💥's whole corner** (`.pbz`, one person on a phone): sideways the band right of the maze below the pet button, upright
the strip right of it — 2.5× the button. A press there is the button's (it shows pressed); the pet button keeps its own.

**CS and YY in 3D** (`heroDraw`, drawn each frame into a small canvas of its own and put down like a picture). Each is a
few solids — body, feet, arms, ears — in its own space (x its right, y up, z out of its front), turned by `yaw` toward
`p.dir` (local, computer and partner players alike), seen from a little above (`HERO_PITCH`), each lit from the sun up on
the right: a highlight, a glint, the far side in shade, light bounced up along the body's lower edge. A part in front of
the body casts a soft shadow onto it. The eyes, mouth, blush and YY's heart are painted ON the body (`onBody`: azimuth,
elevation): they slide round it and go behind it. Walking, the feet step and lift, the arms swing from the shoulder, the
body bobs and leans in, the ears swing back a beat late; a turn goes through the in-between angles (a reversal turns
through facing you); standing 2.5 s it turns back to you; it blinks. Reduced motion: it turns at once and does not bob.
A soft shadow under each of you and one cast toward the lower left, like the blocks'.

Found by looking at a turnaround sheet (every angle, standing and mid-stride, big and at true size), not by any test:
YY's bow, two flat loops, went edge-on from the side and read as a **pin** — it is two rounded lobes now; CS's lop ear
seen from the side was an upright oval in the middle of the body and read as a **patch** — it hangs and tilts back.

The little clouds and 闷闷 are lit puffs (`puffSprite`, once per size and look); the pets turn round (`pet._fx`) instead
of snapping to a mirror image, and stand on the same soft shadow.

kartbomb-test `look`: names out of the top bar, 卡丁车 stepping its resolution down mid-race and getting faster with no SVG drawn per frame, it faces the way it walks (four ways), turns back to you standing, the eyes are on the body (from
the front, none from behind, at the front edge in profile — read from the pose's own pixels), a frame draws no SVG,
blocks on whole device pixels with fractional rows, the vignette a CSS layer and the canvas opaque, ≥ 40 fps both ways up
on a CPU canvas at 4× (old file: 20 / 28), reduced motion. `touch`: 💥's corner, sideways and upright. `move`: a reversal
turns through the in-between angles. A trap on the way: `document.querySelector('canvas')` is a menu thumbnail
(`#pv-kart`), not the game's `#cv`.

### 🤝 各用自己的手机 — the two games on two phones (2026-11-28)

The couple's private channel (§7.235) under event `kb`, kept up only while the game page is
open (`__kbHost.live`, `Live.want('kb')`; `__kbHost.online()` is "logged in"). The same
rules as 一起回家 (§7.33): **each phone is in charge of its own player; the host — the phone
that pressed 叫 TA 一起 — runs what belongs to both.** 卡丁车: each drives its own kart full
screen; 闷闷 is driven on the host's phone. 烟花炸弹: each walks its own player and sets its
fireworks down at once (shown at once, set down for real by the host); the host runs the
monsters, the fireworks going off, the boxes and what they hide, the goal, the little house
and who won, and sends the partner's phone its world ~6 times a second while anything moves.
The maze's boxes are the same on both because the host sends its seed (`seeded(opts.seed)`);
monsters carry ids.

- **Starting:** 🤝 on the menu (卡丁车) or in 一起闯关 / 对战's chooser (烟花炸弹) → the host's
  start card (track and class, or place and pet) → 「叫 TA 一起」 sends `go` (resent until
  answered) → the partner's phone shows 「CS 想和你比一场」 with only its own choices (how to
  steer; its pet) → 「出发」 sends `ok` → the host starts. 不比了 / a game already open /
  the other game open answer `no` / `busy`. Both pressing at once: CS's game wins.
- **Who counts what:** a hit on the partner is counted on the partner's phone (`hurtP`
  returns for a `remote` player; on the guest, monsters, 闷闷 and the rain are checked
  against its own player in `guestWorld`); the partner's pickups reach the host as `take`
  and the goal is counted there; the door uses where the partner's phone last said they
  were (`px/py`). Each phone pays its own `_me()` (§6) — the winner of a race, both for a
  maze — and keeps its own records.
- **Numbered events, resent until confirmed** (`netEv`, `ak` on every message): a finish
  (`fin`, with that phone's own race time — the order is by time, the same on both), a 布丁
  dropped and taken (`pud`/`pudx`), a 小雨云 (`rain`), the 季节门 (`gate`, decided by the
  host), a firework, a kick, a pickup, a pet's skill (`bomb`/`kick`/`take`/`skill`), the end
  (`end`), a pause (`pz`: one phone pauses both, either carries on). A burst (`bx`) and the
  world's banners (`say`) are sent once: the next world update is the backstop.
- **再来一次 / 下一条 / 下一关 / 下一局** from either phone: the host's phone starts it;
  from the partner's phone it is asked for (`rq`) and then starts there without asking again.
  重来 is not in the pause card on two phones.
- **Leaving:** ✕, Esc and closing the page say `bye`; a partner silent for 3.5 s shows
  「等 TA 的网络…」, for 25 s is given up on. A race goes on (on the guest's phone 闷闷 becomes
  its own); a maze ends — it needs you both.
- **Never trust the wire:** options in `go` are checked (`netOpts`) before anything is
  built; positions and numbers are clamped; our own login on another device (`w === ME.k`)
  is not the partner; a different `KB_V` names the old app instead of half working.

- **A race on two phones runs on ONE clock** (reported 2026-11-28: 「when i done the first round
  the timing is more than second ppl」). Each phone timed its own kart by its own game clock,
  which stops while that phone holds the picture for a hit and runs slow on a struggling phone
  (`dt` is capped at 1/30: a phone at 24 fps runs its whole race at 80%). The partner's phone
  also started its countdown a network delay before the host's. So the finish order could be
  the opposite of what both had just watched (reproduced: CS over the line 0.3 s first,
  「YY 第一名」 0:02.5 against 0:04.2 on both phones). Now the guest's phone measures the host's
  clock from its quickest ping (`NET.off`, NTP-style, pinging every 0.5 s until the race is on);
  the host picks a start 0.5 s ahead on its clock (`run`), both count down from it; finishes are
  stamped on that shared clock less each phone's own pauses (`G.clockT`, rounded once so both
  phones hold the same number); the clock on screen is the same. GO lands 6–46 ms apart on a
  120 ms line and the gap between two finish times is the gap between the crossings.
  `kartbomb-net-test` `clock` replays it: YY's phone stopped for 2 s of hits, CS first anyway.

What building it turned up:

- **The envelope's own fields were overwritten by the payload.** `netSend` did
  `Object.assign({ t, v, w }, data)`, and a finish carries its time as `t`: the message type
  became a number and every finish was dropped — so was the maze's world (`w`, also the
  sender's name) and its end and banners. The envelope is assigned last now; **no payload
  field may be called `t`, `v` or `w`** (times are `tm`, durations `d`, the world `wd`).
- **「出发」 stopped being resent as soon as the host said hello.** A hello is not an answer:
  with the first 出发 lost on a bad line the host waited for ever. It is resent until the
  host's game is really going (`NET.started`: its first position or event).
- **Measuring the drawing:** reading the two pages "at the same moment" is two evaluate
  calls tens of ms apart — a kart length — and made a working prediction look 3–8 off. The
  suites record each page's own kart and its copy of the partner's every frame with the wall
  clock and compare the copy with the real path at the same instant (`drawGap`).
- **A glide that chases a moving kart always trails it** by speed × glide time (2.4 at full
  speed). The kart is drawn at the prediction, and the correction a new message makes fades
  out instead. The prediction carries each message by its own lateness (arrival − send time
  beyond the quickest recent one) along the bend it was taking.
- **What it costs:** a kart says where it is every 160 ms, and at once when it does what the
  other phone can't guess (a drift, a boost, a spin, a jump, a jump in speed — against what
  was *last sent*: a speed bucket flipped every frame at an edge); hellos drop to every 5 s
  while playing. Racing ~7.5 a second per phone, a maze host ~7, the partner ~4 walking —
  about 110 k billed an hour of two-phone play, ~18 hours inside the Free plan's 2 M a month
  with everything else. kartbomb-net-test fails above 10 a second.
- Drawn where it really is (a kart is 2.6 long): good line 0.4 typically, ~1 nine times in
  ten; a 4G line (120 ms, jitter 80, 5% lost) ~1 and ~2.5; the live backend 0.35 and 0.9.
  Measured with the karts apart: since both start together they race side by side, and a long
  bump (each phone pushing its own kart off a copy a moment old) is real but brief, and not what
  the prediction is judged by.

`tools/kartbomb-net-test.js` plays all of it on two pages of `tools/kb-harness.html` (a
stand-in for the app that can add delay, jitter, loss and a dropped line; `BROWSER=webkit`);
`tools/kartbomb-live-test.js` does it again through app.js on the live backend.

What the try-out rounds found, each worth keeping: a `<p id="keys">` on the page
collided with the in-game key legend (now `#gkeys`); `strokeText` was 36% of a
frame until text became cached pictures; result cards spilled off short screens
until `#msg`'s grid row was `minmax(0, 1fr)`; a benchmark with every kart on AI
ends at once (`every()` of nothing is true); leaf piles were no brake at all until
they capped top speed; ramps on bends threw karts off the track.

`tools/kartbomb-test.js` plays the games themselves (geometry, every mechanic, the
cups, races and mazes end to end, controls held both ways up, nine tracks and seven
mazes, phone and laptop sizes, frame rate, reduced motion, WebKit);
`tools/kartbomb-net-test.js` and `tools/kartbomb-live-test.js` play them on two phones (above);
`tools/kartbomb-app-test.js` plays them inside the app (opening from 小游戏, who is
playing, payouts and the cap, YY's side, the records in Prog, ✕ / Esc, day and
night, the song waiting, 390 / 844×390 / 1280 and 经典, and WebKit);
`tools/sync-live-test.js` §3b carries the records and a paid track from a phone to an
iPad on the live backend.

## 7.38 🧸 hero3d.js — the same 3D CS, YY and pets in every game (2026-11-29, v-99)

After the 游戏大计划 (a plan page with picks: smooth + the same CS and YY everywhere first, then 两周年), the user asked for
「the performance and design」 now. The 3D drawing that 烟花炸弹 got in v-97 moved into **`hero3d.js`**, one file used by
kartbomb.html (烟花炸弹, 卡丁车) and coop.js (一起回家), so there is one copy to keep right.

- **Loading.** kartbomb.html writes `<script src="hero3d.js?v=<its own v>">` before its main script (document.write, so
  it is there when the page runs; the same version as the page, so a deploy can't mix them). app.js's `_coopLoad`
  loads `hero3d.js?v=APP_VERSION` before coop.js. **Every use has the old flat drawing as its fallback** (drawPlayer,
  drawPet, drawKartSprite, puffSprite, coop's drawChar): a missing file must never break a game — kartbomb-test `look`
  and coop-test `3D` block the file and play.
- **Nothing in it reads a page's globals**: the screen's sharpness comes in as `o.dpr` / `dpr`. coop.js draws in device
  pixels already, so it passes `dpr: 1` and a scale in device pixels.
- **Poses**: walking (`wa`, `a`), `seated` (in a kart: no feet, hands forward on the wheel), `air` (feet tucked, arms
  up), faces normal/happy/hurt/down/strain (a determined face for pushing) and `blink`.
- **Drawn once, kept.** `sprite()` caches a pose by every input (160); `petSprite()` by kind, 16 angles and 12% size steps.
  一起回家's walk is 12 steps a stride and its size 12% steps scaled to the exact size, so two of you cost what the flat
  pictures did.
- **一起回家**: a three-quarter view (±0.8 rad, about 46°: turned your way, both eyes still showing — at ±1 rad only one
  eye showed) that turns through the front when you turn round. Wings and the shield are still drawn in the old
  100 × 112 box round it (`wingsAt`, `shieldAt`).
- **卡丁车's drivers** are the 3D CS and YY seated, turned `π − rel` (rel: the kart's heading against the camera's, as
  `drawKartLive` uses it — at +90° the nose points right), in 16 steps; 闷闷 and the 小雨云 are the lit puffs. A race
  frame draws no SVG.
- **The pets** (dog, cat, bunny, bear) are 3D in the maze and at the kart's start line, turning to face their way.
  Looking at the turnaround sheet found what no test would: the cat's flat ear triangles went edge-on into a stick
  from the side (now a solid: the outline round a tip over a base with depth, `hull`), and the dog's floppy ear was a
  patch on its head (it hangs and swings back, like CS's).

**卡丁车, smoother** (on top of v-97): its words and numbers are on their own canvas, `#cvh`, at the screen's sharpness,
so the world canvas may drop to 1× on a phone that can't keep up (the race's floor; the maze stops at 1.3); the sky is
a copy made once per view and colours (`v.skyC`; a 季节门 changes the colours); a rival between the camera and you (you
are 5 behind it) fades out between 4.6 and 3.4 instead of filling a third of the screen. Mid-race on the slow test
(CPU canvas, CPU 4× slower): 8 → 24–34 fps at 1×. Still not 60 — the scenery list and stretching the road are what's
left.

**烟花炸弹's maze, made not painted** (once per level, no cost a frame): blocks darker where they meet the floor, the top
edge in the sun, a sheen on top, satin ribbons with a line of light; a burst has a fireball flash and soft lit smoke
(`fballSprite`, `puffSoft`); each place has its own light from the upper right in the vignette's CSS layer (`grade`).

Measurement trap: one run of the slow test said 10 → 6 fps where the run before said 9 → 29 with no change to the race —
the machine was loaded. Compare runs, never trust one. And a test that counts "any huge canvas draw" also counts the sky:
the rival check compares the same frame with and without the rival instead.

## 7.39 🏎️ 卡丁车 at 60 on a slow phone (2026-11-29, v-100)

Asked for: 「can make it perfect? make sure full final test and past it all with no bug and good experience」, after v-99
left 卡丁车 at 24–34 fps on the slow test. The same test (CPU-drawn canvas, CPU 4× slower, a bot steering your kart, the
countdown run as players have it — `tools/kart-fps.js`): **57–60 fps on every track, both ways up**; two on one phone
48–57 (was 34–50). Looks unchanged: `tools/kart-ab.js` puts the committed version and the working copy through the same
seeded race and compares the frames — 0.4–0.7 of 255 on average, hairlines where a kept picture is scaled a few percent.

- **The sky is one picture all the way round** (`skyPano`): gradient, sun or moon, clouds, the far land and the air over
  it, laid out by angle at the usual field of view, made once per place and screen size; a frame copies the part in
  front of you at whole pixels. It was about a third of a frame. A boost widens the view and the sky doesn't follow
  (nobody can tell). At night the stars twinkle live between its two layers (`base`, `over`). A screen too wide for one
  picture (over 8192 px round: a laptop, which is fast) paints them as before (`liveSky`).
- **The road takes the air's colour as each row is made** (`fogA`), not from a gradient over the view, and only its rows
  are copied out of an opaque picture (a source rectangle from the horizon down; the row above is a copy of the first,
  so smoothing never pulls in anything else).
- **The words layer is redrawn only when it changes** (`hudDue`: a key of what it shows), and at least 15 times a second
  for the clock and the little map. **The vignette is the `#vig` layer here too** (`kartVig`, one per view, under the
  words); menu thumbnails still paint theirs. One view covers the whole screen, so nothing is cleared under it.
- **Pictures are made once, at sizes on a ladder ~1.4× apart, in the screen's own pixels** (`LADDER`/`ladder()`; `TLV`
  for trees), so a step of resolution doesn't remake them, and drawn by shrinking the next size up a little: trees with
  their shadow and haze (`treeLevel`), your kart and a rival right beside you (`kartNearPic`, 128 angles), the drivers
  (`driverPic`), the pets at the start, 闷闷 and the rain cloud, kart shadows. Words that grow in the world (a 季节门's
  sign, the start banner) are made at 12% steps and scaled (`textC` `o.fit`), the outline made for the step too.
- **Nothing is made mid-race.** Every late frame in the first traces was one that made a picture: at 12% (trees) and 4%
  (karts) size steps, things growing as they came nearer made new pictures every frame — 500 canvases in 4 s. The ladder
  cut that; the start card and the countdown make what a race will want (`G.warm`, `warmUp`: every tree height, the pets,
  the drivers seen from behind, your kart's angles ±40°); a rival not made yet is drawn face by face that frame, and at
  most one new rival picture is made a frame (`G.nearMade`), so a frame never costs more than drawing them did.
- **A phone that can't keep up** steps its world down when a second averages under ~54 fps (> 18.5 ms), and 卡丁车 has one
  more step, 0.8×. Only downward, kept for the visit; the words stay sharp on `#cvh`.

What cost a round each, worth knowing next time:
- **A frame counter must start its clock at the first frame it counts.** One started 600 ms early read every 60 as 50 —
  a "cap" that looked like the game and survived switching everything off. The trace said 180 frames in 3 s.
- **Count what a frame makes.** Patching `createElement('canvas')` and keeping the call stacks found every builder.
- **'stars', 'sea', 'mountains' are not tracks** (night, beach, snow): an unknown place quietly falls back to 樱花. Both
  tools refuse one.
- **A test that skips the countdown (`G.count = 0.01`) skips the warm-up too** — and measures a race nobody plays.
- **In a CPU-canvas trace, `Commit` is our own drawing being painted** (recorded during the frame, rasterized when it is
  handed over). It hardly shrank at 0.8×: what was left was the number of things drawn, not their pixels.
- A `const` used by set-up code above its line is in its temporal dead zone (the tree heights, again §7.27's trap).

### Two on one phone (2026-11-29, v-101)

Asked the same day, before 两周年: 「yes work before, and makesure all working logically and make it smooth」 — two on one
phone ran 48–57 on the slow test against 57–60 for one. They race side by side, so each view has the other's kart and
driver right beside it all race, and every view draws the whole world again.

- **A picture not made yet borrows the nearest one made**, for the frame or two until its own is made: a rival's kart
  ≤ 3 of its 128 angle steps away (about 8°) or the next size on the ladder; a driver (`driverNear`, one new driver
  picture a frame, `G.drvMade`) the same turn with the usual face, the next of the sixteen turns, or the next size. Only
  with nothing near is a kart drawn face by face. **Past the ladder's top** (a driver is 1.6× its kart, and a rival is
  drawn until it is 3.4 from the camera) it borrows the top size: `LADDER.indexOf` is −1 there, and `LADDER[-1 + 1]` is
  the SMALLEST picture, which would have been blown up into a blur for a frame. Found reading the code, not by a test.
- **Wall pieces wholly off a view's sides are not drawn** (`mg`, before their tops are projected): half the pieces near
  you splay out past the edges, and two views drew them twice. **Stars** were let through up to a whole view-width past
  each edge (`pano.fov` is the view's whole width, the test treated it as half). **Bunting** is one fill per colour (the
  flags never touch). 611 drawing calls a two-player frame → 358, pixel for pixel the same picture (checked in lockstep).
- **Each view's words are drawn again for its own changes** (`v.hud`): both were, whenever either changed — your place
  popping as you pass 闷闷, your item spinning. Both still redraw together 15 times a second, and the clock shows the
  race time taken at that tick (`G.hudClk`). The first try gave each half its own schedule, half a period apart, and a
  screenshot caught CS at 0:07.1 beside YY at 0:07.2; kartbomb-test `look` asserts the halves agree (and fails on that try).
- **Each view's road buffer is smaller** (36 000 pixels; one view keeps 62 000): each view is half the screen. **The
  view turned round, face to face, copies its sky without smoothing** (turned exactly 180°, every pixel still lands on a
  pixel). **Words that grow in the world are made at √2 steps** (were 12%: a sign growing from 6 to 100 px makes about 8
  pictures, not 25). **One more step down** (0.65×) for two on a phone that still can't keep up; one player stops at 0.8×.

**A drift goes the way your hands steer** (found by D1's turn check failing now and then, in v-100 too). 自动漂移 starts a
drift after 0.22 s of hard steering at speed, and took its direction from the steering after 辅助转向 had blended in its
pull back from the edge: ← held into the left edge at speed drifted to the RIGHT at 50 of 85 spots round five tracks, and
the drift's low grip slid the kart off the road anyway (35). Now a human's drift takes `k.st` (`hand`), and no drift
starts by itself while the assist pulls you back (`help > 0.3`); a drift under way goes on. 0 of 85 the wrong way, 27 off.
kartbomb-test `mech` puts ← and → into both edges round two tracks (it fails on v-100: 10 and 6 of 16), and D1 reads the
wheel as well as the heading: next to the left edge on a right-hand bend the assist rightly turns you with the road.

Measured on the same laptop, the versions taking turns: two on a phone, live after letting the resolution settle (18 runs
each, `SETTLE=9000`), v-100 54.6 fps in the middle and 30.9 at worst → v-101 57.2 and 54.0, and 95% of frames on time in
11 runs of 18 against 5; the CPU per frame on the same race (`kart-cost.js`) 4–15% less at the same resolution, 19–27% at
the new step. One player the same or a little less (up to 7%; one track level), the same 59 fps.

What cost a round each:
- **Frame rates on a shared laptop say little.** Other programs took the load average from 3 to 150 during runs, and
  one track swung 20 fps between two runs of the same code. `tools/kart-cost.js` counts the drawing thread's own CPU
  time per frame (ThreadTime), which a busy laptop delays but doesn't add to: a few percent from run to run.
- **A drawing call the clip throws away costs almost nothing.** Cutting 41% of the calls moved the cost by about 1%:
  the painter rejects a shape outside the clip before touching a pixel. What costs is pixels covered and the JS that
  makes the call — switching parts off one at a time (`kart-calls.js` says what is drawn; switching off says what it costs)
  found the split: things standing in the world 55%, the road 25%, the words 12%, the sky 2%.
- **Two copies of a race drift apart** unless the race is re-seeded every frame: the countdown's warm-up makes pictures
  with Math.random for 6 ms of the clock a frame, so how many it made changed the race. An upright 海边 that read 16%
  slower was two different races; re-seeded, it is 6% faster. Both new tools re-seed.

## 7.40 🔢 Which version is this?

Asked 2026-11-29: 「can show the updated time and version in the app? so i can know which version ady done」. 设置's last
line says 「版本 v-100 · 11月29日 10:30 更新」 with the full name under it, from `APP_VERSION` and **`APP_BUILT`** (when it
went live, Singapore time — bump both together; `tools/version-test.js` checks they are the same day). The first open
after an update says 「已更新到 v-100 · 11月29日 10:30」 once (`noteUpdate`, from the session-up hook); a phone opening the
app for the first time only remembers the version. Per phone, like the shop's NEW badges.

## 7.42 📱 The app's own icon

Reported 2026-11-30 with a screenshot of the Mac's Dock: the app was a blank square. index.html declared **no icon at
all** — no favicon, no touch icon, no manifest — for its whole life, so every device made up its own (a screenshot on an
iPhone, a blank tile in the Dock).

- **Declared all three ways** (v-108): `manifest.webmanifest` (192 + 512 icons, `display: standalone`, start and scope
  `./`), an `apple-touch-icon` 180×180 and a 32×32 favicon, and `apple-mobile-web-app-title` 「恋爱积分簿」 — the Dock
  named it after the `<title>`, 🐾 included. Which one a device reads is not documented: Safari's Dock has been reported
  reading the manifest and ignoring the touch icon, iOS the other way round. Keep all three.
- **`display: standalone` is load-bearing.** A manifest without it means `browser`, and a new iPhone home-screen icon
  would open in a Safari tab instead of as the app.
- **`.gitignore` has `*.png`** (the test screenshots). The first fix would have pushed index.html pointing at icons the
  site never got; `!/icon-*.png` and `!/favicon-*.png` let them through. A new image the app ships needs its own exception.
- **Drawn from code**, `tools/make-icon.js` (the opening screen's glossy tile and two drawn paws, not the emoji): full
  bleed and opaque, because iOS and macOS round the corners themselves and iOS paints transparency black. `PREVIEW=` draws
  it at Dock sizes to look at.
- **An icon is copied when the app is ADDED.** A changed icon reaches nobody who already has the app until they add it
  again — and removing a home-screen web app deletes its storage (it is its own app, §7.31): signed out, per-phone
  settings gone. A Mac web app can take a new icon in place, signed in: open it, the app's name in the menu bar › 设置
  › 通用 › 图标 ("click to choose a different image for the Dock icon" — `icon-512.png` will do).

`tools/icon-test.js` checks the tags, that every file is served at the size it claims, opaque, and not gitignored, and
that Chrome reads the manifest with no errors and calls it installable (in a real profile: Chrome calls nothing
installable in incognito, which is what Playwright's default context is). Point `APP_URL` at the live site after a push.

## 7.43 🪙 Coins from the games

Asked 2026-11-30: 「help me build if play game also can earn money to buy items」 — the user picked **2 a level, 30 a day**.
A game used to pay only love points (≤ +3 a day, about 1.5 小窝币).

- **Every level cleared pays its player `GC_PER` (2) 小窝币 — replays too — at most `GC_DAY` (30) a day each**, on top of
  the love points, which stay exactly as they were (the month's score is the couple's, not the games'). `gameCoins(levels,
  label, quiet)` in app.js pays and says so (a toast; the mini games' own result card instead). Where it is called: the mini
  games' `_mgSettle` (levels cleared in the run; 照片拼图's size is its level), coop.js on every 一起回家 clear and every
  ♾️ 段 and every 默契拍拍 round passed (`API.coins`; never in the bot's 默契拍拍, never on a made level), kartbomb.html on
  every race won (not 影子赛) and every maze cleared (`HOST.coins`, after the `G.shown` guard, so a redraw can't pay twice).
  Each phone pays its own player (`_me()`), on two phones too.
- **A coin from a game is 2 pet EXP**, like a picked flower (`petExpDerived` adds `gameCoinsAll() × 2`), so the one wallet
  (EXP / 2), the pet's growth, its stored high-water and re-adopting (petBase) all work as they did.
- **Kept per person, per device**: the 'play' save (Prog) carries `gc: { <device>: { t: ever, d: day, n: that day } }`,
  the device id a random `gc_dev` in localStorage. A phone and an iPad add up instead of overwriting each other (`mergeGc`:
  the bigger of each counter); today's cap is summed over all of a person's devices. The partner's come from their save,
  read with the other EXP sources (`_loadStatsSources` → `S.gcPartner`).
  **In the same `Promise.all`, not after it** (v-112): v-110 asked for it once the four others had answered, which cost a
  round trip more on every stats load (§7.41) and, at start-up, sent it after 继续 — `instant-test.js` §8 caught it.
- **game-save keeps it honest**: a counter only grows, by at most two days' worth in one write, no day over the cap (+2)
  across devices, a device's counter never disappears — and a save from an older app (no `gc`) gets the previous coins
  carried over instead of wiping them. Deploy the function before pushing an app that relies on the rule.
- **A deploy does not type-check.** The first deploy (2026-11-30 23:08) used `prev` in `play`, whose signature only took
  `next`: it bundled fine and answered **500 on every save with coins** for four minutes, until `supabase/test-games.mjs`
  caught it and the fix went out. Run that suite straight after every game-save deploy — a phone's failed save keeps its
  local copy and tries again, so nothing was lost, but nothing synced either.

- **🪙 怎么赚小窝币 — the guide** (v-117, asked 2026-12-06: 「can show the guide how to earn coin?」). Every coin figure is
  a door to it: the house's chip (`.hm-coins`, a button now, with a 「?」) and the 小窝 shop's badge (`#decor-coins`), both with a 「?」, and
  the 小窝's coin pill (`#pet-coin-pill`, plain: tests read its text), all through `_coinTap` → `openCoinGuide()` (`.cng-root`, z 175, listed in `_GC_KEEP`, Esc caught in
  the capture phase so it closes the guide and not the house under it). It shows the wallet (`nestCoins`, earned, spent
  — the same numbers the shop uses), today's games for each of you (`gcToday`; the partner's from `S.gcPartnerToday`,
  only when signed in) and six ways to earn, each with what it pays and a 「去…」 that goes there (`coinGo`; the garden's
  sheet when the house is already open). **The amounts come from the same constants as the wallet** — `EXP_W` (the EXP
  each thing is worth, which `petExpDerived` now reads too) halved, and `GC_PER` — so the guide can't drift from what is
  paid. No pet adopted yet: it says the wallet starts on that day, with 去领养.
`tools/coins-test.js` (the list's line, a run's card, the wallet and EXP, the cap, a new day, the per-device merge, the guide);
`tools/coop-test.js` §3 and `tools/kartbomb-app-test.js` A2 (a clear and a win pay, replays again); `tools/sync-live-test.js`
§3c (a phone and an iPad on the live backend, the partner reading them, the server refusing 500 at once);
`supabase/test-games.mjs` 🪙 (every rule above, attacked).

## 7.44 🔄 A new version reaches an open phone by itself

Asked 2026-12-01, right after v-111 had to be told 「close the app and open it again」: 「make sure everything is auto
update and auto show without anything manual」. The loader (§7.41) runs only when the app OPENS, and a phone keeps it
open for days — a home-screen app resumes, it does not reopen — so every deploy waited for someone to close it, open it,
tap the start page and type the password. `Upd` in app.js (v-112):

- **Check** when the app is looked at again (`visibilitychange`, `pageshow`) and every 10 minutes while it is on screen:
  a HEAD for app.js's ETag against the one this page loaded (the loader's `?e=`), and only when they differ the first
  8 KB of app.js (`Range`) for its `APP_VERSION`. GitHub Pages gives every edge the same ETag and answers ranges
  (206) — checked 2026-12-01. Nothing new costs a few hundred bytes.
- **Only forward**: by the trailing number (`-112`), so an edge still serving the release before can never pull a phone
  back to it; a version re-saved under a new ETag is remembered (`sameTag`) and not fetched again.
- **Reload by itself only when it costs nothing** (`busy()`): not hidden (it waits to be looked at), nothing open from
  the `BUSY` list (games, the house, films, comics, sheets, the full-screen pages), no text box in use, no points still
  on their way (`_inFlight`), no tap in the last 15 s; otherwise it asks again every 10 s. Coming back to the app is the
  usual moment: nothing has been touched yet. **A new overlay or page that holds unsaved work belongs in `BUSY`.**
- **Waiting behind something open, it says so** — once per version, and again on coming back to the app (`noted`):
  「🔄 有新版本 v-N · 退出这里就会自己更新」, a 5 s toast (`showToast(msg, ms)`; `.toast` is outside game-cover, so it shows
  over the house and every game). Reported 2026-12-01 as 「still cant skip」 an hour after v-113 went live: the phone had
  sat in 我们的家 watching the video the whole time, on v-112, and nothing said an update was waiting. Not for typing or
  a recent tap — those clear within seconds.
- **Back where it was**: the reload goes to a new address (`?u=`, so no cached index.html — §7.27) and leaves
  `upd_resume` in sessionStorage; index.html's head script hides `#start-page` from the first paint (`html.upd-back`),
  and `Upd.resume()` at the end of boot removes it, closes the sign-in, returns to the tab and the scroll, and says
  「已更新到 …」 (`noteUpdate(true)`). The saved session is what signs it in — the password is never stored. If the
  session didn't survive, the start page comes back and it is the usual sign-in. Only for the reload THIS tab asked for,
  within 90 s; once per version per tab (`upd_tried_<v>`). The song comes back at the first tap (`Music.kick`).
- **Off except on the live site** (`*.github.io`) or with localStorage `upd_on = 1`: the local suites edit app.js under
  open pages and would otherwise be reloaded mid-test. `upd_every` shortens the 10 minutes for the test.

`tools/update-test.js` serves the repo the way GitHub Pages does (ETag, max-age, ranges) and swaps app.js under an open
page, Chrome and WebKit: nothing new / re-saved / older → no reload; 小游戏 open, typing, a tap a moment ago → it waits;
a game open → it says 「有新版本」 once over the game; closed → reloads into the same tab with no start page or sign-in and 「已更新到」; the periodic check; hidden then looked
at again → at once; signed in on the live backend → back in, signed in, never a glimpse of the start page; a fresh open
still shows it; off elsewhere.

## 7.45 💞 两周年 in the three games — open on the day, and they stay

Planned 2026-11-29 (the 游戏大计划: 两周年 in all three games, opening only on 12-24 and pushed hidden before; the user's
own idea of a night-city drive for 卡丁车, and A: it stays after the week); a design preview built in the real games came
back with the picks on 2026-12-01: **比赛 only the two of you (no 闷闷)**, 兜风 only on the city, their photos by date, 24
hearts, the island and 两年的路 stay after the week, a gold 「2」 keepsake.

- **When:** `_annivTwoOpen()` in app.js — the couple's second anniversary from `start_date` (the 2/29 rule of
  `annivOccasion`), and from then on for ever; no start date, closed. The games ask the app (`__kbHost.annivOpen`,
  coop's `API.annivOpen`); kartbomb.html alone (no app) goes by the date, and `?anniv` shows it ahead of time for a look.
  Hidden means hidden: kart's menu (`tracksOn()`), the maze's places (`placesOn()`), 一起回家's home card, and the 季节门
  never picks the city (`!t.anniv`).
- **🏎️ 两周年夜城** (`TRACKS` id `city`, `anniv: true`): the 11-29 heart route (the road draws a heart on the map). It is
  the first track with **districts** — `zones` by the route's own fraction (`ZONES`: down, river, park, hill, party), each
  with its own pieces and its own ground (painted one cell a unit and stretched, `T.zcell`) — and a **river**
  (`def.river` makes `def.water`): off the road it is water you splash into, the road crosses it on two bridges painted
  as decks (`T.def.river` in `buildTex`) with **railings** (walls at `hw + 0.9` wherever the road or its edges are over
  water, ±5 indices, so nobody slips in at a bank). New pieces: `tower0–2` (stand back `BACK` 4.2), `shop0–4` (signs
  奶茶 花店 电影院 甜品 礼物), `lamp`/`blamp`, `ntree` (the hill's — the snowy `pine` read as a mountain), `bush`,
  `fountain` (its pool painted on the ground), `balloon2` (the gold 「2」), `bill0–3`. `CLEAR` keeps lights and photos out
  of the night air's fog (the 「2」 went dull brown like a far tree). `far: 'citynight'` is the skyline all round;
  `skyFireworks` bursts in the world (fixed by angle, seeded by time slot, one path per colour — one call per spark had a
  two-player frame at 434 calls against 星空夜路's 327); 「两周年快乐」 banners (`T.banners`, drawn like bunting with text).
  **Where the balloon stands was measured:** inside the heart it was in view 6% of a lap (you look along the road, which
  circles it); a search over the map put it past the tip at (50, 99), 19%.
  **比赛** is `['cs','yy']` (two phones / two on a phone) or `[ME.k, other]` alone — no `'mm'`. **兜风** (`opts.cruise`, only
  on an `anniv` track, checked by `netOpts` on the other phone): only the humans, the lap held at 1 so nothing finishes,
  no clock, 🌃 where the place goes; ✕ or ⏸ end it. The start card's 「玩法」 row switches; the cup button and the 季节门
  tip are off on the city.
  **Billboards** show the couple's first four photos, oldest first (`HOST.photos`, async, sorted; `loadBills` at page
  open and race start): each one that arrives replaces its drawing in `SPRITES`, `FOGSP` and the race's own size cache
  (`G.dropTree`). Loaded with `crossOrigin` and drawn anyway without it — nothing reads those pixels back.
- **💣 两周年 island** (`PLACES` id `anniv`): a heart of land in a night pond (`MAPS.anniv`), 24 hearts — one a month — 11
  in heart boxes (`H`: type 3, two bursts, drawn as pink heart boxes for this place) and the rest (+2 spare, 26 in all) in gift boxes
  that hold no photo; the item is `lheart` (`heart` was already the extra-life pickup). Gift boxes lavender so the heart
  boxes stand out; the shore glows pink and lanterns float (`PL.id === 'anniv'` in the floor). **`PL.starts` is honoured
  now** — the engine had ignored it and put you both in the corners, which on this map are pond. Two computers clear it
  7 times in 8 (69–116 s); the bar is 2 in 8.
- **🤝 两年的路** (coop.js): six fixed stretches (`ROAD2`: 冬 · 12-24 → 春 → 夏 → 中秋 → 一周年 → 第二年, months counted from
  `start_date`), riding ♾️'s machinery — `run.anv`, `road2Spec` (a made stretch, one puzzle from the first two levels of
  that world, a flag, a made stretch; hearts rain on the last), `road2Named`. Not a level that changes world as you walk:
  `G.L.world` is read in dozens of drawing paths and caches, so the world changes between stretches, where ♾️ already does
  it, and two phones already stay in step (`endlessWire` carries `anv`; `NET_V` 10; a 7th stretch is refused). Between
  stretches a card (`road2Card`) with the date and the photo from that stretch's months (`road2Photo`; else a drawing of the
  two of them), on by itself after 7 s; out of hearts → the usual 再来一次 with every heart (`endlessAdvance` refills), never
  the end; 先走到这里 has its own card and writes no ♾️ record. The finale (`road2Finale`): 「两周年快乐」, 在一起 N 天
  (`road2Days`, inclusive), +1 the first time (key `A2`), the keepsake, `save.road2`. Coins per stretch like ♾️. Test hooks
  `startR`, `winNow`, `road2`; the bot's `playR` walks all six two ways, with and without damage.
- **The gold 「2」** (`_anvKeep`, `_anvHas`): finishing the city's 比赛 (either place), clearing the island, or walking
  两年的路 in the first eight days (the anniversary and the 7 after) records the day in `anv_keep_<who>`, carried by Prog
  (`play.anv`, `mergeAnv`: every game, the earlier day — no server change: game-save checks only the fields it knows) and
  read for the partner with their coins (`S.anvPartner`); a game's card in 小游戏 wears the 「2」 if either of you has it.

What its first run found (2026-12-02), each fixed:
- **The island could hold fewer than 24 hearts.** Its 11 heart boxes are fixed; the rest went into gift boxes chance puts on
  the open ground (crates 0.42 of ~37 squares, less three photos: about 12, against 13 needed), so some layouts could never
  be cleared — the computers' 7 in 8 on 12-01 was luck (3 in 8 on the next run). When a layout comes up short, more gift
  boxes go on the open ground, never beside a start or a monster's door (`keep`): 26 hearts on all of 200 layouts.
- **The 「2」 week was seven days** (12-24 → 12-30): `_anvWeek` looked back 7 days; it looks back 8, so 12-31 counts.
- **On a phone on its side the road's cards fell off the screen** (the photo stacked over the words pushed 回家 / 再走一次
  below 390 px). Under 560 px tall and over 560 wide they are two columns: the photo left, the words and buttons right
  (`.cg-road-card`, `.cg-road-end`).
- **A photo on a stretch's last day showed in the next stretch** (found 12-05). `road2Photo` cut the months with
  `toISOString()`, so in Singapore every border was a day early (§2): 03-23, the last day of 冬 · 12-24, went to 春. The
  borders are local days now; anniv2-test §4 puts a photo on each side of one.
- **A tower and two street lamps stood in the river** (kartbomb-test's scenery check, the same day). `okTree` asked `wet()`,
  one point below a piece, and the river's band slipped past it at its edges; in the city every spot round a piece must be
  dry now (`wetT`; other tracks' scenery is unchanged). The bridge lamps stand on the railing over the water on purpose,
  and the check knows it.

`tools/anniv2-test.js` (`ONLY=gate,city,island,road,keep,fit`, demo + a faked clock): the gate on 12-23 / 12-24 / years
later, no start date, a 2/29 start, the keepsake week; the city's two bridges railed all the way over (full lock into each
railing splashes nobody), 比赛 just CS and YY driven to the end, 兜风 never finishing, the 季节门 never the city, 兜风 on the
wire only for the city, the billboards = the four oldest photos in date order; the island's goal, 11 heart boxes + 26
hearts, starts on land, two computers clearing it; the road's six stretches and their places, 731 days, the wire (a 7th
refused), a card with that stretch's photo going on by itself, a stretch again with every heart, the finale +1 once and
the 「2」, the bot four ways; the 「2」 kept once in the week and never after, on yours and YY's cards, merged per device;
every card at 360 → 1280 both themes. Two phones: `tools/coop-endless-live-test.js` §7. `App._anvTest` and `__kb.netOpts / bills / MAPS / tracksOn / placesOn` are its hooks.

## 7.27 🔁 The stale-HTML guard must COMPARE, not just check presence

`app.js` is always fetched fresh; `index.html` (which carries every bit of CSS
and the page structure) can sit in a phone's cache for days. `ensureFreshHtml`
existed for exactly this — but it only fired when the `app-html-v` meta was
**absent**. A cached index.html still has the meta, just an older value, so it
sailed through and the user ran **new JS against old HTML/CSS**: new elements
unstyled, a whole new layout invisible, `EXP 148还差 152` with no separator
because the class that adds the line break didn't exist yet.

- `HTML_V` in app.js must equal `<meta name="app-html-v">`. **Bump both.**
- The guard compares them and reloads once with a cache-busting query.
- The "already retried" flag is **keyed by version**, or one stale flag blocks
  every future release.
- Belt and braces: put a literal space in markup that relies on CSS for
  separation, so a momentary mismatch degrades to `EXP 148 还差 152` rather
  than nonsense.

**Also: the minute tick watches the DATE, not only the hour band.** A phone
left open overnight kept yesterday's day count and never showed the new
season's furniture until the user happened to navigate. `_lastDay` is
initialised to `null` and latched on the first tick — calling `todayStr()` at
module top level hits the temporal dead zone and kills boot outright.

---

## 7.255 📏 One rhythm for the home stack

Every card on the home page must share **one width, one left edge, one gap and
one internal padding**. Three separate drifts were visible on a real phone
before anyone measured:

- `#partner-wx` had `padding: … 14px` and the duo tiles `13px`, against `18px`
  on the hero and the rows — content sat 4–5px out of line down the page.
- `.letter-banner` and `.checkin-banner` kept `margin-bottom: 14px` from the
  pre-hero layout while everything else moved to `12px`, so the vertical gaps
  visibly stepped as you scrolled.

They were also **full-bleed** while `.score-card` below them used
`margin: 8px 16px`, so the top half of the page looked like a different app
from the bottom half. Everything is `0 16px 12px` now.

**Set the inset on each rule, not as a grouped override.** A grouped
`.a, #b, .c { margin: … }` loses to `#partner-wx` (an ID beats a class) and to
any class rule declared later in the file — half the stack silently ignored it.

`days_test.js` asserts all six cards, `.score-card` included, share one width,
one left edge and one gap, and that nothing touches the screen edge. Add any
new home card to that list.

## 7.256 📅 「在一起 X 天」 counts inclusively, in LOCAL days

Two bugs in one line, both reported:

1. `Math.floor((Date.now() - start) / 86400000)` is **exclusive** — the day you
   got together showed **0 天**. The first day is day 1.
2. `new Date('2024-12-24')` parses as **UTC midnight**, then got compared
   against a local `Date.now()`. At UTC+8 the number rolled over at **08:00
   local**, not midnight — it changed over breakfast.

`daysTogether()` builds a **local** midnight from the Y-M-D parts and diffs
whole calendar days, `+1`. Any future "days since" figure must do the same.


## 7.257 🎬 The anniversary film opens on the DAY, once per phone

On each anniversary of `start_date` (and every 1000th day) the first open
shows a sealed envelope; opening it plays a ~50s film built from that year's
photos, counts, a line the partner wrote, and the pet. `annivOccasion(d)` is
the single source of "is today the day" — the home tip, the trigger and the
tests all read it.

- **The device date decides** (§2). 00:30 in Singapore is already 12-24.
- **Only after the couple is in the app.** Not over the splash (`#start-page`),
  not over the login card. A resumed session boots *behind* the splash, so
  the real showing comes from `connect()` after 「继续」.
- **Seen is per device and not synced** (`anniv_seen_<date>`), so whoever
  opens first can't use it up for the other. 「稍后再看」 only snoozes for the
  session; the home tip always replays it.
- **Two-account:** the envelope carries your own name, and the quote is the
  *other* partner's line.
- **Signed photo URLs die after 4h** — the film re-signs them on start, and
  a dead image falls back to a colour card instead of a broken icon.
- Styles are injected from app.js (`anv-*`), so a stale cached index.html
  can't leave it unstyled (§7.27).

Found while building it: `_lastDay` was latched on the first clock tick, so
an app opened at 23:59:30 latched the *new* day at 00:00:30 and never saw
midnight — no day count, no new stock, no envelope. `boot()` now sets it.

`tools/anniversary-test.js` (faked clock, demo data) covers the dates, both
phones, snooze, midnight, missing photos/pet, expired photos, wide screens,
the 悄悄话 card and sheet, and the song choice. **Run it before every 12-24.**

**The song is decided BEFORE the tap.** Phones only allow sound inside the
tap itself, and a missing mp3 only reports its error after `play()` — by
then the tap is spent and the fallback is silent. `Music.prepareFilm()` HEADs
the film's song while the envelope is showing; the tap then plays whichever
exists (`A Thousand Years (Piano).mp3`, else the default).

### The 两周年 film, made romantic (2026-11-30, v-107)

Asked: 「the video make it more creative and romantic, some emoji cant show properly … skip 一周年」, reviewed as videos
recorded on the real film (stand-ins first, then the couple's own photos with their yes) before 「can push it」.

- **Scenes:** `open` (the envelope's flap lifts, the seal breaks, a letter rises) → `date` (two stars, CS blue and YY pink,
  come together and a drawn line traces a heart; 「那天，两颗星星遇见了」) → `count` (a heartbeat glow, 「每一天，都有你」) →
  `photos` (polaroids on clothes pegs under a string of fairy lights, swinging in) → `things` (a handwritten love list on
  lined paper; the numbers count up in `_anvRender`) → `letter` (the 悄悄话 or her letter line on letter paper, signed,
  wax seal) → `pet` → `heart` (the photos fly into one heart around a glowing heart: slots spaced by ARC LENGTH, half a
  step off the dip, photos repeat to ≥ 16 — even spacing in the curve's parameter bunched them at the dip and the point)
  → `end`. Every entrance animation restarts on 再看一次 (`.anv-rs`).
- **No emoji in the film's own art** (`_anvHeart` draws the hearts; the snow has drawn hearts): a phone's emoji font can't
  spoil a drawing. The 🤍 that showed as `\x1F90D` in a review video was the recorder skipping `decodeFromSN`, not the app.
- **Names: the film says CS and YY everywhere** (`_ANV_CALL = {}`), its own words included — a first cut that called YY
  宝贝 was walked back (「CS and YY … dun use 宝宝」, 「给宝贝的 → this update to YY」). 宝贝 appears only inside what CS
  wrote himself. anniversary-test fails on 宝贝 or 宝宝 in the film's own text.
- **Each film shows its own year** (`_anvGather` ends the window on `occ.key`, not today): a replay of 一周年 showed the
  last twelve months.
- **A local preview:** `?films` on localhost (never on the live site) puts a panel up that plays 一周年 / 两周年 as either
  phone with the couple's own data, marking nothing as seen (`_anvAs`, `_anvPreview`; as the other phone, its 悄悄话 is the
  login's own `mine`). Recording review videos without ffmpeg: see the memory note on CDP screencast + Swift AVAssetWriter.

## 7.258 💌 周年悄悄话: the one date the SERVER decides

Each partner can seal a line (≤200 chars) for the next anniversary from
「我们的时光」; on the day it replaces the letter quote in the *other*
partner's film. Table `anniv_notes`, function `anniv-note`.

- **This is the exception to §2.** Everywhere else the client date wins; here
  the client date is exactly what a curious partner would change. The note
  opens at 00:00 on its day **in the writer's time zone** (`tz_min`, stored
  when sealed). Not "the earliest zone on Earth" — that would open a
  Singapore couple's note at 18:00 the evening before.
- **RLS on, no policies at all.** A direct `SELECT` with a session token
  would hand the partner the note early, so only the function can read it.
- The GET never says whether the partner *has* written one — `sealed` is
  about your own.
- Once your note has opened it is delivered: a PUT answers **409**, like a
  posted letter. A note can't be written for a day that has already begun.
- It is in `tools/backup.js`'s table list. `supabase/test-anniv.mjs` attacks
  it live: early read, spoofed date, partner overwrite, third couple, direct
  Postgres read/write, rewrite after delivery.
- **Test text is never the real text.** The note the user picked was copied
  into `tools/anniversary-test.js` as test data on 9-30 and sat in this
  public repo until 10-27. Fixtures use obviously fake sentences; the real
  words only ever go in through the app.

---

## 7.26 🏠 Home layout: hero + duo + rows

> Superseded by §7.36 (the couple's card, 今天, 本月, 常用记分; the duo moved to 一起).
> Kept for the two measuring lessons below, which still hold.

The home cards were five identical full-width rows. Measured, each was ~430px
with the content hugging the left and a lone `›` on the right — **270–283px of
dead space per row**. Two things fixed that:

1. **Fill the trailing slot with something worth reading.** 在一起 shows the
   next milestone (every 100 days, every anniversary, plus 520 我爱你 and
   1314 一生一世); 情书 shows unread/total; 小窝 shows EXP and the gap to the
   next stage. A `›` alone does not justify a third of the row.
2. **Not everything wants to be a row.** 在一起的时光 is the emotional centre,
   so it is a hero (46px number). 小窝 and 共同目标 are both progress, so they
   pair as two tiles in `.home-duo`. 情书 and 签到 keep rows because they carry
   status text that would wrap in a half-width tile.

Two alignment bugs found on the way, both invisible until measured:

- `.pet-banner-box` had **26/15px** padding where every sibling row is 19/19.
- The idle bounce sat on `.char-wrap`, so the **name and score badge bobbed
  with the character** — and since the two sides are deliberately 0.9s out of
  phase, the two "+51" badges sat at visibly different heights. It read as a
  layout bug. The animation belongs on the portrait alone; `bounce_test.js`
  asserts the labels drift 0px across a full cycle while the art travels 22px.

---

## 7.3 ♿ Contrast, tap targets and motion

Audited from **rendered pixels**, not computed styles. Three earlier attempts
at a computed-style checker all lied: they ignored alpha, then guessed at
gradient ancestors, and reported false 1:1 ratios across the app. Screenshot
the element, take the 1st/99th luminance percentiles, compare. Two caveats:
a crop that is mostly background (a thin ✕ in a 36×36 button, a 3-character
chip) under-reports, and an emoji has no meaningful ratio at all.

What that found, all real and all now fixed:

- `--blue`, `--sub` and `--red` are tuned for **fills**. At 10–15px they were
  2.1–3.0:1 on white. Small text now uses `--blue-ink` / `--sub-ink` /
  `--red-ink` / `--nav-off` / `--goal-ink` / `--lv-ink`, which flip per theme.
  The bottom-nav labels — read on every screen — were **2.09:1**.
- **A theme-flipping token is wrong on a fixed-colour surface.**
  `.score-card-header` is the same blue gradient in both themes, so
  `--sub-ink` there went light-on-light-blue and dropped to 1.4:1. It needs a
  hardcoded ink.
- **Watch for duplicate rules.** `.checkin-banner-sub` is styled in *both*
  index.html and the injected block in app.js; the app.js copy won by load
  order and silently undid the fix. Grep both files.
- **A more specific old rule beats a new token.**
  `html[data-theme="dark"] .nav-label` hardcoded the *light* grey and kept the
  dark nav at 3.4:1 long after the variable was correct.
- `.modal-close` had **no CSS at all** — a 14×19 UA-default button.
- `prefers-reduced-motion` needs **one blanket rule**. Per-feature opt-outs
  were added with each new animation, but sixteen older ones (drifting clouds,
  idle character bob, pet ear-flaps) kept moving. The spinner is exempt so
  "loading" still reads as loading.

## 7.4 ⚡ Measured performance (keep it here)

**Login → home: 3.6s** on the live site (2026-10-02). It was 6.1s warm and
11s straight after a deploy, because `Data.init` fetched config, categories,
rewards and punishments one after another at ~1s each. They are independent,
so they now go together — and since four requests can 401 at once,
`_sbRefresh` is single-flight (Supabase rotates the refresh token on use).
Every function call costs ~1s regardless of size; count round trips on the
critical path before anything else.

Cold load **317ms**, DCL 56ms, 432KB, 818 nodes. With a year of data — 220
entries, 120 letters, 40 photos, 24 settled months — home renders in **268ms**
at 2780 nodes, the slowest screen switch is 13ms, and the heap sits at 6MB.
DOM plateaus: 48 open/close cycles of the pet room and 20 weather flips add
zero nodes. If a change pushes any of these materially, find out why.

### 7.41 Answer the tap first (2026-11-18)

A logged-in call costs 0.5–1s even when it returns `[]` — most of it is the
function checking who you are, not the data — so nothing a person taps may
wait on one. Measured with `tools/speed-test.js` (CPU 4×, 4G, a GitHub-Pages
copy of the headers), before → after:

| | before | after |
|---|---|---|
| 继续 → home | 2.6 s | 1.2 s |
| tap a tile → the score moves | 1.1 s | 0.04 s |
| 积分表 / 历史 / 情书 / 商店 open with content | 1.3 / 0.8 / 0.6 / 0.7 s | instant from the second open |
| 小窝 furnished | 1.5 s | 0.85 s |
| API calls per open | 15 → 10 |
| downloaded per open | 195 KB | 16 KB |

What made the difference, and what must not come back:

- **Show what the phone has, then catch up.** 积分表, 历史, 情书 and the
  shop open on the cached lists and redraw only if the server's answer differs (a redraw
  replays the rows' rise-in, so an unchanged answer must not cause one). 历史
  shows 加载中 until it has really fetched — `S.historyRecords` starts as
  `[]`, which must not read as "no history".
- **Points are optimistic** (`_saveRows`). Rows join the ledger under a
  local id at the tap; the POST's answer gives each its real id, or takes it
  back out with a toast. `refresh()` stays the only reader of the server's
  list: it keeps rows still in flight (`_inFlight`) and a row seen twice — a
  refresh that lands after the insert but before the answer — counts once.
  Edit and delete wait for the real id. A refused 自定义记分 reopens the form
  with the note. `tools/instant-test.js` holds saves back, refuses them and
  races refreshes against them on the live backend.
- **Never load the same thing twice.** The splash already loaded the couple
  with the saved session; 继续 still checks the password (on purpose, §0 —
  commit 5c88fff) but then reuses that load (`_bootWarm`) and refreshes
  behind the open home page. If that early load fails after 继续 has signed
  in, it must not log the new session out (`_logins`).
- **Independent requests go together.** `/entries` goes out with the four in
  `Data.init()` (used once, and only if nothing was written since —
  `_writeGen`, bumped by every non-GET); rewards with punishments; history
  with letters and photos; the room's stats with its furniture.
- **app.js is loaded by its ETag.** A HEAD asks which app.js is live and the
  script tag loads `app.js?e=<etag>`: the same version comes from the cache, a
  deploy changes the URL. `?v=Date.now()` downloaded 170 KB on every open. Two
  traps found on the way (`tools/loader-test.js`, Chrome + WebKit): a
  `Cache-Control: no-cache` *request header* on fetch() makes Chrome skip its
  cache entirely, and WebKit's fetch() did not use the cache at all where a
  plain script tag did.
- **The song is `preload="none"`** — it starts on the splash tap anyway, and
  pulling 2.6 MB at page load raced app.js for the phone's bandwidth.
- **Measuring:** `page.route()` turns the browser's HTTP cache off, so a test
  that routes anything sees every open as a first visit. `speed-test.js` keeps
  weather out by DNS instead, and serves the repo with GitHub Pages' headers
  (python's http.server sends none).

---

## 8. 🚀 Shipping checklist

```
□ node --check app.js
□ Bump APP_VERSION and APP_BUILT (Singapore time, when it goes live) in app.js (and app-html-v in index.html if HTML changed —
  BOTH, matching: HTML_V in app.js must equal the meta. See §7.27)
□ Deploy any changed function:  npx supabase functions deploy <slug>
□ Drive the real flow in a browser — don't trust that it "should" work
□ Check BOTH light and dark
□ Check phone (390) + iPad (820) + laptop (1280) if layout changed
□ Re-run: node supabase/test-full.mjs         (backend, 116 checks)
  (+ node supabase/test-games.mjs when game-save changed)
□ Re-run the browser suites in tools/ that touch what changed
  (settle-test.js, season-test.js, anniversary-test.js, room-test.js, birthday-test.js, identity-test.js, ui3d-test.js, games-test.js,
  fireworks-live-test.js, smooth-test.js, instant-test.js, coop-test.js,
  coop-live-test.js, coop-net-test.js, coop-stars-test.js, coop-endless-test.js,
  coop-endless-live-test.js, coop-editor-test.js, coop-editor-live-test.js, coop-story-test.js,
  coop-story-live-test.js, kartbomb-test.js, kartbomb-app-test.js, kartbomb-net-test.js,
  kartbomb-live-test.js, anniv2-test.js, home-test.js,
  home-live-test.js, sync-live-test.js, nav-test.js, version-test.js, icon-test.js, coins-test.js, update-test.js,
  part1-test.js, part2-test.js, bed-test.js, furniture-test.js, coop-levels-test.js — serve the repo
  on :8765 first, or any port with APP_URL=http://localhost:PORT/index.html;
  loader-test.js and speed-test.js serve it themselves)
□ node supabase/cleanup-test-accounts.mjs --yes   (the suites leave couples behind)
□ git commit + push (GitHub Pages auto-deploys)
```

**Deployment reality:** both halves now deploy by command — the frontend on
push, functions via the CLI. Nothing is pasted by hand any more, so the old
advice to batch up schema requests no longer applies; a column is
`alter table … add column` and a function is one deploy.

Two things that are still true:
- **A function is deployed independently of the frontend.** Deploy the
  function first when a change spans both, or the pushed app calls an
  endpoint that doesn't answer yet.
- **Supabase CLI 3.x** (2026-11-18) refuses to read `supabase/config.toml`
  without a top-level `project_id` (now there — a local name only), and when
  an agent runs it, it will not deploy to production until the user has said
  yes (`--yes`). Ask; don't pass it on your own.
- **The service-role key lives only in the function runtime.** It must never
  reach `app.js`, which ships publicly. The client gets the publishable key,
  which is safe precisely because RLS is `SELECT`-only.

---

## 8.4 💾 Backups

A managed database is not a backup. Supabase removes the "the instance may be
reclaimed" risk that the old free PDI carried, but an accidental delete, a bad
migration or a closed account still lose everything just as completely. Weekly
runs are load-bearing, not optional.

- `node tools/backup.js` — writes `backups/<timestamp>.json`: every table,
  plus each photo's **bytes** embedded as base64.
- `tools/install-backup-schedule.sh` — macOS `launchd`, every 7 days,
  `StartInterval` (not `StartCalendarInterval`) so a week missed while asleep
  fires on next wake instead of silently skipping.
- `backups/` and `tools/backup.local*.json` are gitignored — this repo
  deploys **publicly** on every push, and they hold a live key plus the
  couple's private letters and photos.

**It authenticates with a service key, deliberately not a login.** The first
version signed in as a partner and that was wrong three ways: it needed
somebody's password to set up, the session expired while the job runs weekly,
and Supabase revokes every session when a password changes — so the backup
would have silently stopped the next time either of them changed theirs. A
backup that quietly stops is worse than none, because you believe you have
one. The key also bypasses RLS, which is what lets one run capture **both**
partners' bags.

That last point was a real gap, not a hypothetical: ServiceNow's `/bag`
filtered to the caller's own rows, so every backup ever taken silently omitted
whichever partner wasn't logged in — and at migration time YY's seven
unredeemed items had to be read off a screenshot because nothing had them.
An `r41` resource was written to fix it and never deployed. If you ever add a
per-person endpoint, ask what the backup sees.

Two details worth keeping:
- **PostgREST caps a response at 1000 rows.** This couple is past 500 entries
  already, so the read pages explicitly. A cap that silently truncates an
  archive at a round number is the same class of bug as §4.5.
- **Photo bytes, not URLs.** Storage hands back signed URLs that expire; an
  archive full of dead links is not an archive.

The ServiceNow credential is parked at `tools/backup.local.servicenow.json`
for the rollback window and can be deleted once that instance is retired.

---

## 8.5 🛠️ Maintenance mode

`MAINTENANCE.on` at the top of `app.js` closes the app: the login form is
replaced by a notice AND a saved session is not auto-resumed (otherwise
whoever was already signed in keeps using a half-updated build).

- Reopen: set `on: false`, push.
- Test the real login while it's closed: visit `?dev=1` once (sticks on that
  device); `?dev=0` clears it. Convenience gate, not a security boundary.
- Local Demo stays reachable either way.
- **Browser tests must call `App.demoMode()` directly**, not click
  `.demo-link` — that link lives inside the hidden login card.

---

## 9. 🧪 Testing

| Suite | Covers |
|---|---|
| `node supabase/test-full.mjs` | 116 live checks against the real backend: auth + pairing, scoring, settle (incl. stale previews, simultaneous settles, backdated entries), shop, buy, bag, claims, decor (incl. the free 周年 gift), letters, photos, avatars, cross-couple isolation, unauthenticated refusal |
| `node supabase/test-anniv.mjs` | 周年悄悄话: sealing, the server-side date lock, and every way round it |
| `node tools/anniversary-test.js` | 周年小电影 + 悄悄话 UI in a browser, faked clock (serve the repo on :8765 first) |
| `node supabase/test-api.mjs` | Narrower slice — auth, config, categories, entries, RLS bypass attempts |
| `node tools/season-test.js` | Seasons by faked clock: every theme boundary through 2030, the limited-stock calendar, the drop cards, each festival's home sky / room / pet / outfit, reduced motion, keepsakes that expire, and 周年 (theme, free gift, claim, placement, midnight) |
| `node tools/artsheet.js [--season 万圣节,秋] [--date …]` | Not a test — pictures to LOOK at: the catalog at true size, a furnished room day/dusk/night, the shop tabs |
| `node tools/birthday-test.js` | 生日惊喜 in a browser: dates (2/29, age), both phones, preparing and sealing, the teaser, 00:00 with the app open, nothing prepared, typing at midnight, a moved phone date against a mocked server, the 🎂 tab, every scene at 360–820, replay |
| `node supabase/test-surprise.mjs` | 生日惊喜 live: birthdays in config, sealing, the early read and the "was anything prepared?" leak, spoofed zone, third couple, direct Postgres, moved birthday, delivered rewrite, three opens → one coupon, the receipt |
| `node tools/ui3d-test.js` | 新外观 and the login screens: off by default, the 设置 switch, the ＋ sheet saving a real entry, the 月末结算 chip, entry actions on tap, tilt, the room's light letting taps through and never moving furniture, turning it off cleanly, reduced motion, 360/390/820 both themes. Run the other browser suites again with `?look=classic` in `APP_URL` (they run in the new look by default) |
| `node tools/identity-test.js` | "Who am I" with the whose-points switch on the partner: weather slots, letter/photo authorship (server-stamped), who may open, rewrite or delete a letter — live backend, local app |
| `node tools/room-test.js` | 小窝 taps and placement: a piece behind the pet can be picked up, the pet still reacts, bubble/rug don't block, new pieces land in view (360/390/820) |
| `node supabase/test-live.mjs` | The couple's live channel, attacked: both partners join and hear each other; no login, another couple, a made-up id and the public door are all shut out |
| `node tools/fireworks-live-test.js` | Shared fireworks with two logged-in phones on the live backend: the same shell both ways, different screen sizes, one toast per volley, taps that are not for the sky, junk on the wire, background/foreground, ordinary nights open no connection |
| `node tools/smooth-test.js` | Frame pacing with the CPU slowed 4×: home, scrolling, the ＋ sheet, sheets, 小窝, both games, 我们的时光, and each firework show while tapping and scrolling. Fails under 50 fps or on a stall over 120 ms. Run it alone |
| `node tools/instant-test.js` | Taps that answer at once (§7.41), on the live backend: points move before the POST answers, a refused save is taken back, a refresh mid-save neither loses nor doubles a row, 签到 double taps, a refused 自定义记分 keeps its note, 积分表/历史 open before the server answers, 继续 doesn't reload the couple, an early /entries is dropped after a write |
| `node tools/speed-test.js` | Not pass/fail except for a few budgets — the table of what a phone waits for (CPU 4×, 4G, GitHub Pages headers): open, 继续, a tile, each screen, KB and calls per open. Compare medians, never one run. `ROOT=<dir>` measures another copy (e.g. the live version) |
| `node tools/loader-test.js` | The app.js loader in Chrome and WebKit: a deploy reaches the next open, an unchanged app.js is not downloaded again, a failed HEAD or no fetch still boots |
| `node tools/games-test.js` | 小游戏 (§9 is 照片拼图: a square board of square pieces from their photo, taps and arrow keys, 看原图, +1/+2 by size and nothing more for the same size, the row, the record, the photo wall in the 客厅, the same 今日拼图 on both phones and a new one tomorrow, no photo / a dead link → the drawing, 5×5 at 360–820 both themes): the payout tiers, one payout per person per game per day (derived from the entries, not the flag), tomorrow pays again, the pet catching for real, cards from photos with fallbacks, 360/390/820 both themes |
| `node tools/coop-test.js` | 一起回家 and 默契拍拍 in the real app: the bot clears all 50 levels (one phone and alone), first-clear payouts and the +3 cap, the no-pet case, 360/390/820 both themes |
| `node tools/coop-editor-test.js` | 🛠️ 关卡编辑 on one phone: levels stored as runs decode exactly and junk is refused (the wire too), the editor (ground fill and shave, eraser, planks, ≤ 3 stars, the box and the raft needing room, undo, longer/shorter, name and look kept, 6 at most, delete twice), 试玩 building exactly the grid, clearing → sendable, a change → draft, undo → cleared again, the bot on a made level, partner levels listed only as sent and cleared, results kept (best time, every star), the merge (incl. no `coop: null`), 360–820 both themes |
| `node tools/coop-editor-live-test.js` | The same on two logged-in phones, live backend: A1 makes, clears and sends a level (it reaches A1's save), B2 lists it, both play it together, B2's result comes back to A1's card, a made level with bad rows on the wire is ignored |
| `node tools/coop-endless-test.js` | ♾️ 一直走下去 on one phone: 4000 made stretches checked for fairness (gaps, runways, steps, spikes, no springs), 200 段 of specs (a new world each 段, storms, the dark, 1→2→3 puzzles, each from its own world), the wire refusing junk, the bot walking 144 段 in both modes and most with real hits, the run (card, next 段 by itself, hearts that carry over, 这一段重来, stopping, running out, the record), points at 3 / 6 / 10 段, the sync merge, 360–820 both themes. `RUNS`/`DMAX`/`ONLY` |
| `node tools/coop-endless-live-test.js` | The same on two logged-in phones, live backend: 一起出发 starts the same 段 on both, a 段 walked and the next one on both, the hearts the same on both, the guest hurrying it on, stopping from either phone, another run from the guest, running out, both records, an unknown piece on the wire ignored (sent with this version — it was sent as v 6, which the other phone drops for its version, so it tested nothing); 💞 两年的路 with the couple's start date two years ago today: the same stretch on both, its card on both, the next on both by itself, 先走到这里 from the guest ending it on both |
| `node tools/coop-levels-test.js` | The level work of 2026-12-23 (`ONLY=labels,flags,pieces,dot,guide,spots,two,old,counters`; §6d `spots` = the review fixes of 2026-12-24: a spot in every piece of all 74 levels, one hanging back both ways, S13's stove, the net banner, the last heart, the count over a restart; §6c also the guest's hit far ahead): M38's 「新：跷跷板」 and tip, the new flags with the same stars, the two night pieces, the 难度 dot at 390/320/1366 both themes, 「我来带路」 (the offer, the move, the pay rules, the boss, never on the endless road or a made level, a story level, two phones on a local channel, an old phone told to reopen), an old save, the counters on the phone only |
| `node tools/coop-probe.js` | Not pass/fail except the two runs agreeing: the bot's time (no hits) and hearts lost (real hits) on each of the 50, two people and one playing both (`LEVELS=M26,…`, `OUT=` to keep it) |
| `node tools/coop-stars-test.js` | Every ⭐ and 💗 in 一起回家 — the 50 and the story's 24 — can be taken, with the real physics: jumps, stacks, springs, updrafts, rides, lifts, balloons (rise, then drift to meet it), at high tide where there is one, with and without the partner holding the buttons (and using the keys) — and no star only by a perfect jump (a 10% weaker jump must still do it) |
| `node tools/coop-story-test.js` | 📖 故事模式 · 自由选关 · 一直走下去 2.0 on one phone (`ONLY=…`, `BROWSER=webkit`): the start screen, the story screen, the prologue and a chapter's opening before its first level (once), each new thing on its own (keys only for their owner, locks, a key home after a fall, a checkpoint keeping locks open, balloons, the tide and swimming from the seabed, clock buttons, the frame — not lifted by walking past it; §9: the stove and its ice, the flag keeping it, the mirrors and the booth, syrup — alone and together), all 24 levels by the bot (two on a phone and one person, real hits), a chapter through to its ending and your photo (no photos / a dead link → a drawing), the next chapter, points once, 自由选关 (worlds, random, short of stars, story levels), blessings, camps, the road of the day, events, the save merge, 360–820 both themes |
| `node tools/coop-story-live-test.js` | The story on two logged-in phones, live backend: the comic on both and either turns the page, then the level starts on both; keys carried and locks opened across the phones; a balloon held and let go on both; a clock button holding the gate open on both and shutting it on both; the frame up on both heads, carried between the phones and opening the gate on both; the stove carried and the ice melted on both; the booth's photo opening the gate on both; stuck in syrup on both and one press popping you both; junk comics on the wire ignored |
| `node tools/coop-live-test.js` | The same games on two logged-in phones, live backend: mirrored moves, hearts, stacking, held gates, pause, both paid on a win, the two-person box, the seesaw, the guest's stomp, 同心锁, wind, portals, the button-driven wheel, the storm, lanterns, the cannon fired from the other phone, the vents' shared clock and the partner's button putting them out, leaving, 默契拍拍's shared verdict |
| `node tools/kartbomb-test.js` | 🏎️ 卡丁车 and 💣 烟花炸弹 themselves (sections as arguments, `KB_URL` to point elsewhere; `exit`: a way out of every start card; `touch`: fingers on the controls — lost lifts, a resize mid-touch, touchcancel, two thumbs, the stick following, 左半屏 (the left half walks, nothing on show), 💥's whole corner, the board upright; `look`: the 3D heroes facing their way, the face on the body, no SVG per frame, blocks on whole pixels, CPU-canvas fps, two on a phone: the halves' clocks always agree and a half is redrawn for its own changes; `move`: walking — no hitches, corners, diagonals, the flip, a wobbly-thumb route; `full`: edge to edge with an iPhone's safe areas, sideways and upright): track geometry, every kart mechanic (drift, jumps, trampolines, wind, leaf piles, falling off the sky track, season gates, rewind, ghosts), both cups, races and mazes end to end, controls (buttons, slider, tilt, stick, d-pad) held both ways up, all nine tracks and seven mazes, each maze's goal, phone → laptop sizes, frame rate, reduced motion, WebKit |
| `node tools/kart-fps.js` | Not pass/fail unless `FAIL_UNDER=`: 卡丁车's frame rate on a slow phone (CPU-drawn canvas, CPU 4× slower, the countdown run), every track both ways up, `TWO=1` for two on a phone, `SETTLE=9000` to let the resolution settle first, `KB_REF=HEAD` for the committed version. Compare runs, never one — and look at the load beside them (§7.39) |
| `node tools/kart-ab.js` | Does 卡丁车 still look the same: the committed version (or `AB_REF=`) against the working copy on the same seeded race, frame for frame; old / new / where they differ saved to `SHOTS`. `AB_MAX=1` fails over 1% clearly different |
| `node tools/kart-cost.js` | Not pass/fail: what a 卡丁车 race frame costs the CPU, the committed version (or `KB_REF=`) against the working copy on the same re-seeded race — the drawing thread's own CPU time, so a busy laptop doesn't move it the way it moves frame rates. `RES=`, `RES2=` (a third column), `CASES=` (§7.39) |
| `node tools/kart-calls.js` | Not pass/fail: every drawing call a 卡丁车 frame makes, by method and by the line that made it (`CASE=night:2p:844x390`, `KB_REF=`) — the list to cut from, though a call the clip throws away costs almost nothing (§7.39) |
| `node tools/anniv2-test.js` | 💞 两周年 in the three games (§7.45): hidden until 12-24 and open for good after, the night city (bridges railed, 比赛 just the two of you, 兜风, the billboards' photos), the heart island, 两年的路 (stretches, cards, a stretch again, the finale, the bot), the gold 「2」, 360–1280 both themes |
| `node tools/update-test.js` | 🔄 a new version reaching an open phone by itself (§7.44), Chrome and WebKit, served like GitHub Pages: nothing new / re-saved / older → no reload, a game open / typing / a recent tap → it waits (behind the game it says 「有新版本」 once), then reloads into the same tab with no start page or sign-in and 「已更新到」, the periodic check, coming back to the app, signed in on the live backend (`ONLY=demo|live`) |
| `node tools/coins-test.js` | 🪙 coins from the games (§7.43): the 小游戏 list's line, a run's result card, the wallet and the pet's EXP, 30 a day said out loud, a new day, a phone and an iPad merged per device; 🪙 怎么赚小窝币 — from the house's chip and the shop's badge, the wallet's numbers, the six ways and what each pays, today's bar, Esc / ✕, 去花园 / 去玩 / 去领养, dark, 360×740 |
| `node tools/version-test.js` | 设置's version line (APP_VERSION, APP_BUILT, both themes, readable) and the 「已更新到」 note: once after an update, never on a first open, never twice |
| `node tools/icon-test.js` | The app's icon (§7.42): manifest, touch icon and favicon declared, every file served at the size it claims, opaque to the corners, not gitignored; Chrome reads the manifest with no errors and calls it installable; standalone, a 512 icon. `APP_URL=` the live site after a push |
| `node tools/kartbomb-app-test.js` | The two games inside the app (§7.37): opening from 小游戏 full screen, never asking who you are, 倾斜 allowed, +1 for a first win / clear, nothing twice, 拿满 after three, YY's phone paying YY, the records in Prog and their merge, 今天's chip, ✕ and Esc, the app's day and night and the bands round the frame, the app's song pausing and coming back, 390 / 844×390 / 1280 / 经典, WebKit |
| `node tools/kartbomb-net-test.js` | 🤝 卡丁车 / 烟花炸弹 on two pages of `tools/kb-harness.html` (`ONLY=kart,bomb,junk,net`, `BROWSER=webkit`): finding each other, being asked and saying no or 出发, the same track / boxes / pets on both, each drawn where they really are (timestamped, `drawGap`), a 布丁 and a 小雨云 crossing, the same finish and end card with each paid on their own phone, 再来一次 from the partner, pause, leaving; the maze: walking, monsters, a firework set down on the partner's phone going off on both, a monster's touch, a 📷, falling and being picked up, the little house, 下一关, 对战's next round; junk, our own login elsewhere, an old version; a lost 出发, a 4G line, a dropped line, ≤ 10 messages a second |
| `node tools/kartbomb-live-test.js` | The same through app.js on two logged-in phones, live backend: the channel only while the page is open, finding each other by name, a race with the winner alone paid into 本月记录, a maze with both paid, leaving |
| `node tools/coop-net-test.js` | The same two phones over a simulated phone network: how evenly the partner moves (good / 4G / poor), stacking and the box on 4G, nothing lost when a socket drops (heart, star, flag, hit, win), a locked phone pausing both through a 27 s call, a partner gone for good, simultaneous picks, 下一关/重来 with a lost request, falls, gift blocks, crumbling clouds, stomps, the same login on an iPad, token renewal and refusal, 默契拍拍 verdicts through jitter and a drop, a 90 s soak, two slow phones. `PHONE_B=webkit` for an iPhone partner |
| `node tools/nav-test.js` | 首页 · 积分 · ＋ · 一起 · 商店 (§7.36, `ONLY=…`, `LOOK=classic`; §10: the night sky above the card, 流星 head first and never behind it): the bar in order in both looks, every page and pane and the old names landing in them, 今天's rows and each button (and YY's side), 本月 = the score card, the four tiles staying put, every 一起 tile opening its place, the shop under the bar, ＋ on top from every page, 320–1280 by day and night with nothing under the bar or off the side, keyboard, reduced motion, HTML_V = the meta |
| `node tools/home-test.js` | 我们的家 on demo data and a faked clock (`ONLY=…` sections, `BROWSER=webkit`; §16 is v-109 and v-113: the video in a small window — a skip on its player kept and sent to both, sized from any edge or corner (laptop, iPad), put down anywhere, 最大 by a double tap —, the app's song waiting, the house's own furniture moved and walked round, 跳舞 together; §15 is 🔊 音箱 · 💻 电脑 · 🎹 小钢琴: the songs, where you stand, the music box, the screens, the keys; §14 is the night sky: thirty stars twinkling, the real moon, 流星 the same on every phone, the meteor-shower calendar, a wish by a tap on the sky; §13 is 🎨 布置: the 35 pieces, the 小店's tabs, putting them anywhere the house's logic allows, front and back, two layouts of the tray; §12 is the two of you: 💞 互动's four actions, walking up and facing each other, hand in hand with either leading and letting go on the stairs, walking round the sofa and never through it, the clock keeping time, birds / fireflies / butterflies, reduced motion): the garden rules on their own (five waterings, two a day together, three dry days droop, the saving watering doesn't count, one flower picked once), a week of tapping through it, seeds opening with flowers and festivals, every way to move (a tap anywhere on a floor, the stick, the keys incl. diagonals, walls with doorways, smaller further back, behind and in front of the sofa) incl. stairs and the view following, upgrades and festival pieces from the one wallet, festivals by date (12-24 is both 周年 and 圣诞), a save whose answer is lost, offline actions kept across closing, the 客厅 = the 小窝, the full-screen layout at 360×740 / 390×844 / 430×932 / 844×390 / 820×1180 / 1280×800 both themes (the house under the top buttons, the bottom buttons off the floor), reduced motion, and the screen used only by its buttons: the welcome, every menu closed four ways, a whole week of gardening by the 「下一步」 chip alone, and a laptop playing it all from the keyboard (§11: held walking, blur, stairs, Space, E, H/J/K, 1–4, Esc, ⌘ left alone, the key labels — and none on a phone) |
| `node tools/bed-test.js` | 我们的家 T1 (2026-12-06): the bed's two spots, lying down (head on the pillow, the duvet over you), lights out at night with 呆呆 at the foot, asleep after leaving (12 h), 盖被子 / 晚安吻 / 一起睡 and the note found next time, waking up in bed, the save's note rules, the lamp switch, phones, upstairs, reduced motion; the dark (lights out in bed, a room switched off) still there after the house is drawn again and at midnight (2026-12-24) |
| `node tools/polish-test.js` | The quality pass of 2026-12-24 (`ONLY=fonts,contrast,taps,map,errors`): no `font: … inherit` shorthand left (browsers drop it) and the real buttons' computed size/weight, text contrast ≥ 4.5:1 sampled behind the glyphs (首页 chips, 小游戏 cards, 一起回家 cards, 自由选关 ★/time/coins, the story map's ✓, the comic's buttons) in both themes, taps ≥ 44 (去玩, ✓ chips, `.cg-seg`), the level cards' small text ≥ 12 px, the story map's circles apart with every ✓ in sight at 360/390/820, 0 page errors |
| `node tools/furniture-test.js` | 我们的家's furniture (2026-12-06, v-116): every piece in the real look, seats on the swing, café, parasol table, picnic mat, rocker and beanbag (sitting ON them, swinging in time with the seat and on both phones), every tap action, the switches and the TV on both phones, the sakura's seasons, reduced motion, 390 / 844×390 / 1280 |
| `node tools/part2-test.js` | 我们的时光's ‹ 返回, years + months, no start date → 设置, the photo viewer (‹ › keys swipe Esc, delete only there); 小窝 on its side (two columns, the room there) |
| `node tools/home-live-test.js` | 我们的家 on two logged-in phones, live backend (§9e: 跳舞 on both phones with a partner standing up from the sofa, a moved 茶几 followed; §9d: the same song at the same second, coming home mid-song, a piano note across, a video on both, a skip on one player reaching the other; §9c: the same 流星 on both, a wish seen on the other, both on one → hearts; §9b: 🎨 布置 — a piece bought, put out, dragged, turned and put away on one phone and followed on the other): arriving and leaving, tap and hold walking mirrored, wave, 💞 互动 on both phones (a hug in the same place on both, a kiss with the right one blushing, hand in hand following on both, 放手 from either), one garden across phones, both watering at the same instant (both count), both picking one flower (picked once, the loser told who), two seeds for one pot, an upgrade built on both, watering a pot the partner planted a moment ago before their save arrives (§8a — it waits, it is not lost), sitting together, the off-screen tag walking you to your partner, where you left |
| `node supabase/test-songs.mjs` | 我们的家 🔊 your own songs, attacked (run after deploying `songs` and its SQL): a signed upload for one path in your own folder, counted only once the file is there, a resent `done`, the partner listing and downloading it, another couple seeing and touching nothing, only the one who added it deleting it, 10 MB, audio only, 20 at most, the table and the bucket shut to a session |
| `node tools/songs-live-test.js` | ＋ 加一首 through the app on two logged-in phones, live backend (`BROWSER=webkit` for the iPhone's engine): ＋ shows once the function answers, a 4.4 MB file picked the way a person does, its progress, the row on both phones, the partner downloading it once and playing it from the phone, both on the same song, 🗑 only for the one who added it, deleted on both and on the server; 我们的歌单 — a tick, a rename and a whole group on one phone reach the other (with a message on its screen), the same next song on both, saved on the server and seen by a device that opens later. The PUT to the signed upload URL and the download are cross-origin — only a browser checks them (§9.06) |
| `node supabase/test-games.mjs` | game-save, attacked: compare-and-set (stale writes, six rounds of simultaneous writes), the flower count that only grows, bad requests, one house save, each person's own progress slot (the partner reads, can't write), another couple, direct Postgres |
| `node tools/sync-live-test.js` | One person on a phone and an iPad, live backend: 一起回家 levels/stars/times, paid levels and 接零食 records follow from one device to the other; a level paid on one doesn't pay on the other; separate changes merge (the faster time, every star); 卡丁车 / 烟花炸弹 records meet as the best of both and a paid track doesn't pay again on the other device; the garden is the same on both; the second device isn't taken for the partner |
| `node tools/settle-test.js` | 月末结算 in a browser: backdated entries, 补记 rounds, the 409 stale path against a mocked server, double tap, midnight, 年度回顾 and pet EXP over multi-round months |
| ~~Browser tests (scratchpad)~~ | **Gone.** `regression_reported.js`, `icon_sweep.js`, `number_oracle.js`, `artsheet.js`, `art_verify.js`, `responsive_test.js`, `days_test.js`, `bounce_test.js`, `split_weather_test.js` and the pet audit lived in a session scratchpad, which is wiped between sessions — none of them exist any more. The sections below still describe what they checked, which is worth keeping. **Every new test goes in `tools/` and gets committed.** |
| `servicenow/test-*.sh` | **Historical.** Tests the ServiceNow backend, which nothing uses. Kept only while that instance is the rollback. |

The suites register throwaway couples each run — safe to re-run any time.
They do not clean up after themselves, so delete the leftovers when done
(usernames are prefixed `t…` / `f…` and are easy to spot in `profiles`).

**Isolation is tested by attacking, not by reading config.** The suite makes
a third couple and has them try to edit, delete, buy and claim against the
first couple's rows, then re-reads those rows to confirm nothing moved. It
also uses a *genuine logged-in session* to PATCH Postgres directly — which
answers `204`, looking like success, while changing nothing. Assert the value
afterwards; the status code alone would have told you the opposite.

**When a bug is found: add a test that reproduces it before fixing.** Sections
24 (missed settle) and 26 (couple parity) exist because of real reported bugs.

### 9.0 `regression_reported.js` — every reported bug, in one file

One file replays **every issue actually reported** plus the ones found while
fixing them. If a line there goes red, that exact bug is back. Add to it
whenever something is reported; it is the cheapest guard in the suite and it
already caught a silent regression of the 年度回顾/共同目标 mismatch.

**That regression is worth understanding.** Both figures were "fixed" to use a
net basis, and both did — but they floored at different *granularity*:
`lifetimeCombinedPoints` floors **per person** (`max(0,c1)+max(0,c2)`), while
the recap summed a month into one lump and floored that once. Identical for a
happy month; with char1 +200 and char2 −40 they read 200 and 160. The first fix
only ever got tested with both partners positive. When two figures must agree,
test them with **one side negative, both negative, and with settled history** —
not just the happy path.

### 9.05 A YAML block scalar swallows anything at column 1

`season-check.yml` silently stopped running for two commits: a `gh issue create
--body "$(cat <<BODY …)"` heredoc put its content at column 1, which closes the
`run: |` block and makes the rest parse as new top-level keys. GitHub reports
this as a run that *failed with zero jobs*, and shows the workflow's **filename
instead of its `name:`** — that pair is the tell. Never build multi-line text
inside a workflow; emit it from a script (`season-plan.js --issue`) and pass
`--body-file`. Validate with `yaml.safe_load` before pushing.

### 9.06 Four things the migration only found by testing

All four passed review and failed a test. Recorded because each is a shape
that recurs, not a one-off.

1. **A CHECK constraint can quietly outlaw real data.** `bag.source_type`
   allowed `purchase` and `reward` — but furniture writes `decor`. Every
   piece the couple owns, including year-locked keepsakes that cannot be
   re-bought, would have been rejected at insert. When porting an enum,
   enumerate from the *writers*, not from memory.
2. **Being stricter than the old system is still a regression.** ServiceNow
   never blocked deleting a shop item that bag rows referenced; a real FK
   does. Deleting a bought item started failing. `ON DELETE SET NULL` — the
   bag already snapshots name and icon, so history survives without the link.
3. **The command line is not a browser.** Everything passed with `curl` and
   then the app could not log in at all: a browser preflights any request
   with a custom header, and the functions answered `OPTIONS` with 405. Test
   at least one real request from a real page origin.
4. **Success can revoke your own session.** Changing a password invalidates
   every token, so the next call 401s and the app reports the *successful*
   change as a wrong password. Anything that rotates a credential must hand
   back a new session, and a "wrong password" must not share a status code
   with "no valid session" (403 vs 401).

### 9.07 `until(async () => T(a) && T(b))` always passes

`T()` returns a promise, so `T(a) && T(b)` is a promise — truthy — and the check
returns on its first try without looking at either phone. Two checks in
`coop-live-test.js` (「each screen says the other is here」 and the 同心锁 opening on
both phones) and one in `coop-net-test.js` had passed this way since they were
written; the test then tapped a level before the phones had found each other and
passed only on timing luck, until a one-second delay before opening the game made
it fail. Await each side: `(await T(a)) && (await T(b))`. Found 2026-11-25.

### 9.1 Writing tests that don't rot

- **Assert semantics, not storage encoding.** Tests that read
  `JSON.parse(petEquipped).items[1]` all broke when the blob was compacted —
  they were checking the format, not the behaviour. Go through the app's own
  parser (`App._parseEqTest`) so an encoding change is free.
- **Never hard-code an operational toggle.** `maint_test` asserted the login
  page was locked; the moment the system went live it "failed" while the app
  was perfectly correct. Read the shipped flag (`App._maintTest().on`) and
  assert the matching expectation, and force the flag on to exercise the
  locked path even while live.
- **Load the data source before reading derived state.** `S.decorOwned` is
  only fetched in `showPetHome()`, so reading the wallet straight after boot
  reports 0 spent — a false pass. Drive the real flow.
- **Verify a failing assertion is the app's fault before "fixing" the app.**
  Several red lines this round were wrong test setup (free starter items cost
  0; a 34-item blob that never exceeded the cap).
- **Build an oracle for number-heavy screens.** `number_oracle.js` hand-computes
  every displayed figure from a seeded couple, which is what proved 年度回顾
  and 共同目标 finally agree.
