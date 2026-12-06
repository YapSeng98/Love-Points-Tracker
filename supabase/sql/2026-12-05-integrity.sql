-- 2026-12-05: one row per tap, one 签到 per person per day.
-- Apply with:  npx supabase db query --remote -f supabase/sql/2026-12-05-integrity.sql
-- (before deploying the entries function that writes client_id).
--
-- 1. entries.client_id — the phone's own id for a row ('e…'). The app resends
--    a POST whose answer was lost (wifi → 4G mid-answer), and the first one
--    has usually landed already; the entries function keeps one row per
--    (couple, client id) and hands a resend back the row it made. Old rows
--    and old apps have none (NULL), which the index ignores.
alter table public.entries add column if not exists client_id text;

create unique index if not exists entries_client_once
  on public.entries (match_id, client_id)
  where client_id is not null;

-- 2. One 签到 per person per day. Both phones can check the same person in
--    (each shows "not yet" until it refreshes), and a 签到 made after the
--    month was settled used to slip past the app's own check. The function
--    answers the second one with the first one's id.
--    Fails (and changes nothing) if duplicates already exist: look first.
create unique index if not exists entries_checkin_once
  on public.entries (match_id, char, date)
  where category_name = '📅 每日签到';
