-- D84 (TEST DATABASE): field helper + proof of visit; the "(demo)" suffix leaves the display names.
--   1. work_orders: what the proof-of-visit step found (GPS distance to the building's front, weak GPS, the local photo
--      check's verdict, the zonal office's review of a flagged visit).
--   2. visit_proof_rules: Head office's radius (metres from the building's front point) per corporation; none = 50 m.
--   3. zones.office_lat / office_lon: where a zone office is (the Field app's route starts there when the phone's
--      location is off). Left empty: no verified office addresses were provided; the route then starts at the centre
--      of the zone's wards.
--   4. notifications: two more kinds (photo_check: a flagged visit for the zonal office; sent_back: visit again).
--   5. Display names without "(demo)" (users; the name snapshots in work-order events and notifications). The audit
--      log (hash-chained) and review_events (append-only) keep their rows; the app strips the suffix when it shows them.

-- 1.
alter table work_orders add column if not exists proof_status text
    check (proof_status in ('checking', 'verified', 'unsure', 'mismatch', 'not_checked'));
alter table work_orders add column if not exists proof_score real;                   -- CLIP cosine similarity
alter table work_orders add column if not exists proof_reason text;
alter table work_orders add column if not exists proof_floors_system int;            -- the analysis' measured floors
alter table work_orders add column if not exists proof_views int;                    -- street photos compared
alter table work_orders add column if not exists proof_checked_at timestamptz;
alter table work_orders add column if not exists weak_gps boolean not null default false;
alter table work_orders add column if not exists front_m real;                       -- phone -> building front, metres
alter table work_orders add column if not exists proof_review text check (proof_review in ('approved'));
alter table work_orders add column if not exists proof_reviewed_by int references users(id) on delete set null;
alter table work_orders add column if not exists proof_reviewed_at timestamptz;
create index if not exists work_orders_proof_flag on work_orders (zone_id)
    where status = 'visited' and proof_review is null and proof_status in ('unsure', 'mismatch', 'checking');

-- 2.
create table if not exists visit_proof_rules (
    corporation_id  text primary key references corporations(id) on delete cascade,
    radius_m        int not null check (radius_m between 20 and 300),
    updated_by      int references users(id) on delete set null,
    updated_at      timestamptz not null default now()
);
alter table visit_proof_rules enable row level security;

-- 3.
alter table zones add column if not exists office_lat double precision;
alter table zones add column if not exists office_lon double precision;

-- 4.
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
    check (kind in ('assigned', 'due_soon', 'overdue', 'escalated', 'verified', 'photo_check', 'sent_back'));

-- 5.
update users set name = btrim(regexp_replace(name, '\s*\(demo\)\s*$', '')) where name ~ '\(demo\)\s*$';
update work_order_events set user_name = btrim(regexp_replace(user_name, '\s*\(demo\)\s*$', ''))
    where user_name ~ '\(demo\)\s*$';
update notifications set body = replace(body, ' (demo)', '') where body like '%(demo)%';
update notifications set title = replace(title, ' (demo)', '') where title like '%(demo)%';
