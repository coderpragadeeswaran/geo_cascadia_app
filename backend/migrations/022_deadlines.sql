-- D82 (branch gislink): deadlines, escalation, in-app notifications.
-- "Overdue" stays computed, never stored (D71). New: due days per work-order type (per corporation, Head office edits
-- them in Settings), the escalation ladder's steps (one row per step, idempotent), in-app notifications (one per user and
-- event, idempotent by dedupe_key). backend/app/deadlines.py writes all three.

-- 1. Default due days per work-order type (= work_orders.kind) and corporation. No row = the department's due_days
--    (data/org/departments.json: Revenue 7, Electrical 14, Town Planning 14). Applies to orders created afterwards.
create table if not exists wo_due_rules (
    corporation_id  text not null references corporations(id) on delete cascade,
    kind            text not null,
    days            int  not null check (days between 1 and 90),
    updated_by      int  references users(id) on delete set null,
    updated_at      timestamptz not null default now(),
    primary key (corporation_id, kind)
);
alter table wo_due_rules enable row level security;

-- 2. The escalation ladder (deterministic, no AI): overdue (1+ day late) -> reminder to the assigned field officer
--    (level 1); 3+ days late -> the zone's zonal office (level 2); 7+ days late -> Head office (level 3). One row per
--    order, level and due date: the hourly check never writes a step twice; a new due date starts the ladder again.
create table if not exists wo_escalations (
    id              bigserial primary key,
    work_order_id   int not null references work_orders(id) on delete cascade,
    level           smallint not null check (level in (1, 2, 3)),
    due_date        date not null,
    days_late       int not null,
    at              timestamptz not null default now(),
    unique (work_order_id, level, due_date)
);
create index if not exists wo_escalations_wo on wo_escalations (work_order_id, level);
alter table wo_escalations enable row level security;

-- 3. In-app notifications (the bell): assigned to you, due soon, overdue, escalated, visit verified. Each links to its
--    work order. dedupe_key makes every write idempotent (e.g. 'due_soon:<order>:<due date>').
create table if not exists notifications (
    id              bigserial primary key,
    user_id         int not null references users(id) on delete cascade,
    kind            text not null check (kind in ('assigned', 'due_soon', 'overdue', 'escalated', 'verified')),
    work_order_id   int references work_orders(id) on delete cascade,
    title           text not null,
    body            text,
    at              timestamptz not null default now(),
    read_at         timestamptz,
    dedupe_key      text not null,
    is_test         boolean not null default false,
    unique (user_id, dedupe_key)
);
create index if not exists notifications_user on notifications (user_id, at desc);
create index if not exists notifications_unread on notifications (user_id) where read_at is null;
alter table notifications enable row level security;

-- 4. BACKFILL (TEST DATABASE, demo data): realistic due dates for the existing work orders, so the demo shows every
--    state. All 19 non-test orders are in Coimbatore North and were created 5-16 Oct 2026, so "created + the
--    department's days" would make every open order a month late. Closed orders keep created + department days
--    (Revenue 7, Electrical 14): all were closed the day they were created, i.e. on time. Open orders get dates spread
--    around the day this was written (26 Nov 2026): 3 on track, 3 due soon, 5 overdue (1, 2, 4, 7 and 10 days late:
--    reminder, zonal office and Head office steps). Marked work_orders.due_backfilled = true, and each changed open
--    order gets a 'due_changed' event by "system (demo backfill)". Values are fixed dates: on a later day the same
--    orders drift towards overdue, like real ones.
alter table work_orders add column if not exists due_backfilled boolean not null default false;

with plan(number, due) as (values
    ('WO-N-0001', date '2026-11-25'),   -- assigned        1 day late   -> reminder
    ('WO-N-0002', date '2026-12-03'),   -- visited         on track
    ('WO-N-0003', date '2026-11-27'),   -- visited         due soon (1 day)
    ('WO-N-0004', date '2026-11-19'),   -- notice drafted  7 days late  -> Head office
    ('WO-N-0006', date '2026-11-16'),   -- assigned       10 days late  -> Head office
    ('WO-N-0007', date '2026-12-08'),   -- assigned        on track (Electrical)
    ('WO-N-0008', date '2026-11-24'),   -- fixed           2 days late  -> reminder
    ('WO-N-0010', date '2026-11-28'),   -- assigned        due soon (2 days)
    ('WO-N-0011', date '2026-11-22'),   -- with zone       4 days late  -> zonal office
    ('WO-N-0012', date '2026-11-26'),   -- visited         due today
    ('WO-N-0032', date '2026-12-01')    -- with zone       on track
), open_ as (
    select w.id, w.status, w.due_date as old_due, p.due
    from work_orders w join plan p on p.number = w.number
    where w.corporation_id = 'ccmc' and not w.is_test and w.status not in ('closed', 'no_issue')
), ev as (
    insert into work_order_events (work_order_id, user_id, user_name, action, from_status, to_status, details)
    select id, null, 'system (demo backfill)', 'due_changed', status, status,
           jsonb_build_object('from', old_due::text, 'due', due::text, 'backfill', true)
    from open_ where old_due is distinct from due
    returning work_order_id
)
update work_orders w set due_date = o.due, due_backfilled = true
from open_ o where w.id = o.id;

update work_orders w set due_date = (w.created_at at time zone 'Asia/Kolkata')::date
                                    + case w.department when 'revenue' then 7 else 14 end,
                         due_backfilled = true
where w.corporation_id = 'ccmc' and not w.is_test and w.status in ('closed', 'no_issue') and not w.due_backfilled;
