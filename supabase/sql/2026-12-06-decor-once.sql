-- 2026-12-06: a piece of furniture is bought once per couple.
-- decor-buy checked "already owned" and then inserted, so two phones buying
-- the same piece at the same moment were both charged. Fails (and changes
-- nothing) if a couple already owns a piece twice: look first.
create unique index if not exists bag_decor_once
  on public.bag (match_id, decor_item_id)
  where source_type = 'decor';
