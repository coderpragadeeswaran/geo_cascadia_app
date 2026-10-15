-- D71: work orders and the Revenue notice list (Tamil Nadu city-corporation flow): the system finds a likely issue -> an
-- officer creates a work order for a department -> a Field user verifies on site (result + photo) -> Revenue drafts a
-- notice (objection window 15 days) / Electrical marks it fixed -> closed. "Overdue" is computed (past the due date and
-- not closed), never stored. One OPEN work order per object (partial unique index). Every action also writes an audit
-- row (D70); work_order_events is the work order's own timeline.
create table if not exists work_orders (
    id              serial primary key,
    number          text not null,                    -- 'WO-N-0001' (zone letter + running number per corporation)
    corporation_id  text not null references corporations(id),
    zone_id         text not null references zones(id),
    area_slug       text not null,
    department      text not null,                    -- data/org/departments.json id: revenue | electrical | town_planning
    kind            text not null,                    -- not_in_register | extra_floor | use_change | bigger_area | wrong_pin
                                                      -- | asset_not_in_register | dark_stretch
    findings        text[] not null default '{}',     -- every finding of the object (kind = the first)
    object_type     text not null check (object_type in ('building', 'asset', 'dark_stretch')),
    object_id       text not null,
    street          text,
    lat             double precision,
    lon             double precision,
    title           text not null,                    -- plain words
    priority        text not null check (priority in ('High', 'Medium', 'Low')),
    priority_source text,                             -- 'review priority 1' | 'lighting priority' | 'severity'
    status          text not null default 'open' check (status in
                    ('open', 'assigned', 'visited', 'notice_drafted', 'fixed', 'closed', 'no_issue')),
    created_by      int references users(id) on delete set null,
    created_at      timestamptz not null default now(),
    assigned_to     int references users(id) on delete set null,
    assigned_by     int references users(id) on delete set null,
    assigned_at     timestamptz,
    due_date        date not null,
    field_result    text check (field_result in ('confirmed', 'not_found', 'different')),
    field_note      text,
    field_photo     text,                             -- private Storage path (signed links only)
    visited_by      int references users(id) on delete set null,
    visited_at      timestamptz,
    gps_lat         double precision,                 -- optional (the browser asks only over HTTPS)
    gps_lon         double precision,
    gps_accuracy_m  double precision,
    notice_no       text,
    notice_date     date,
    objection_due   date,                             -- notice_date + 15 days
    closed_at       timestamptz,
    updated_at      timestamptz not null default now(),
    demo            boolean not null default false,   -- the D71 demo set (tools/seed_workorders_demo.py)
    is_test         boolean not null default false,   -- made by automated tests (hidden; removed by the tests)
    unique (corporation_id, number)
);
create unique index if not exists work_orders_one_open on work_orders (area_slug, object_type, object_id)
    where status not in ('closed', 'no_issue');
create index if not exists work_orders_zone on work_orders (zone_id, status);
create index if not exists work_orders_assigned on work_orders (assigned_to) where assigned_to is not null;
create unique index if not exists work_orders_notice_no on work_orders (corporation_id, notice_no) where notice_no is not null;

create table if not exists work_order_events (
    id             bigserial primary key,
    work_order_id  int not null references work_orders(id) on delete cascade,
    at             timestamptz not null default now(),
    user_id        int references users(id) on delete set null,
    user_name      text,                              -- the person's display name at the time
    action         text not null,                     -- created | assigned | unassigned | visited | notice_drafted | fixed
                                                      -- | closed | no_issue | due_changed
    from_status    text,
    to_status      text,
    details        jsonb not null default '{}'::jsonb -- never note text of a review, never owner names
);
create index if not exists work_order_events_wo on work_order_events (work_order_id, id);

alter table work_orders enable row level security;
alter table work_order_events enable row level security;
