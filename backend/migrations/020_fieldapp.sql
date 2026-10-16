-- D75 (branch fieldapp): the phone field app, demo photo caps.

-- 1. The field answer is Yes / No / Not sure ('unsure'); 'different' stays valid for visits recorded before D75.
alter table work_orders drop constraint if exists work_orders_field_result_check;
alter table work_orders add constraint work_orders_field_result_check
    check (field_result in ('confirmed', 'not_found', 'different', 'unsure'));

-- 2. The on-site rule (workorders.ONSITE_M): the phone's location when answering, its distance to the object, and the
--    verdict (true = answered on site, false = off site or no location). Decided by the server, never the phone.
alter table work_orders add column if not exists onsite boolean;
alter table work_orders add column if not exists onsite_m double precision;
-- the phone's own id for this answer: a resend of an answer that already arrived is answered "done", not refused
alter table work_orders add column if not exists field_client_id text;
-- when the field photo was taken (the only EXIF field kept in the stored photo)
alter table work_orders add column if not exists photo_taken_at timestamptz;

-- 3. Demo photos (demophotos.py): one row per Street View photo served to a demo session (a view counts once per
--    session), for the caps per session and per day (India time). Holds no image and no URL: the session's hash, the
--    view's key, the day, the time.
create table if not exists demo_photos (
    session_hash    text not null,
    view_key        text not null,
    day             date not null,
    served_at       timestamptz not null default now(),
    primary key (session_hash, view_key)
);
create index if not exists demo_photos_day on demo_photos (day);
alter table demo_photos enable row level security;

-- a demo session that reached a cap: its one audit row is written once (the first time), never per photo
create table if not exists demo_photo_capped (
    session_hash    text primary key,
    cap             text not null check (cap in ('session', 'day')),
    at              timestamptz not null default now()
);
alter table demo_photo_capped enable row level security;
