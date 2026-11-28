-- D94 (TEST DATABASE): phone fixes from the manual check on a real Android phone, and the Practice visit.
--   1. user_prefs.welcome_phone_done_at: the phone's own first-login welcome. Its screens are not the laptop's (tiles,
--      the round Ask button), so finishing the laptop welcome no longer hides the phone one, and the other way round.
--   2. work_orders.practice: a Practice visit, made at the phone's own location (backend/app/practice.py). It is also
--      is_test, so every count, list, scorecard, briefing, escalation and notification that already leaves test rows out
--      leaves it out; only the field officer's own job list asks for it (?practice=1) and shows it labelled "Practice".
--   Schema only: no row is added or changed here.

alter table user_prefs add column if not exists welcome_phone_done_at timestamptz;

alter table work_orders add column if not exists practice boolean not null default false;
create index if not exists work_orders_practice_idx on work_orders (assigned_to) where practice;
