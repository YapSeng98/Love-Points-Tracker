-- 2026-12-06: the goal and the pet count points EARNED; a 兑换 never lowers them.
-- goal_base: the points the two of you had when the current goal was set (a new goal
--   used to be done the moment it was set). 0 for goals set before this.
-- pet_spend_base: set once, the first time a phone counts earned rather than net
--   points — the difference at that moment, so the pet's EXP doesn't jump by
--   everything ever spent. NULL until then.
alter table public.config add column if not exists goal_base integer not null default 0;
alter table public.config add column if not exists pet_spend_base integer;
