-- D83 (branch gislink, TEST DATABASE only — applied with tools/migrate_test.py):
--   1. user_prefs: the morning briefing (on/off, last visits, dismissed today) and the first-login welcome (done)
--   2. wo_escalation_rules: the escalation steps per corporation (Head office edits them in Settings; default 1 / 3 / 7)
--   3. DEMO DATA: zone demo users and demo work orders across all five Coimbatore zones, so the zone scorecard shows a
--      different, believable score per zone and its 4-week trend moves. Every row is marked: users "(demo)" in the name
--      and a password nobody knows (Head office can set one with "Reset password"); work orders demo = true and
--      demo_set = 'D83 scorecard'. Remove them with:  delete from work_orders where demo_set = 'D83 scorecard';

-- 1. per-user preferences ---------------------------------------------------------------------------------------------
create table if not exists user_prefs (
    user_id              int primary key references users(id) on delete cascade,
    briefing_on          boolean not null default true,
    briefing_dismissed   date,                 -- the IST day the "Today" card was closed (it comes back the next day)
    visit_day            date,                 -- the IST day of the last visit
    last_visit_at        timestamptz,          -- the last time the briefing was asked for
    prev_visit_at        timestamptz,          -- the last visit BEFORE today: "since your last visit" counts from here
    welcome_done_at      timestamptz,          -- the first-login welcome was finished or skipped (any device)
    updated_at           timestamptz not null default now()
);
alter table user_prefs enable row level security;

-- 2. the escalation steps (days late) per corporation; no row = 1 / 3 / 7 ------------------------------------------------
create table if not exists wo_escalation_rules (
    corporation_id  text primary key references corporations(id) on delete cascade,
    step1_days      int not null,              -- reminder to the field officer
    step2_days      int not null,              -- escalated to the zonal office
    step3_days      int not null,              -- escalated to Head office
    updated_by      int references users(id) on delete set null,
    updated_at      timestamptz not null default now(),
    check (step1_days >= 1 and step1_days < step2_days and step2_days < step3_days and step3_days <= 60)
);
alter table wo_escalation_rules enable row level security;

-- 3a. zone demo users (only where a zone had none: East / West / Central zonal offices; Revenue and Electrical field
--     staff for South, East, West and Central). Same pattern as tools/seed_org.py DEMO, but no usable password.
insert into users (username, name, title, role, corporation_id, zone_id, password_hash, department)
select u.username, u.name, u.title, u.role, 'ccmc', u.zone_id, '!demo-no-sign-in (Head office: Reset password)', u.department
from (values
    ('east.zonal',          'East Zone AC (demo)',            'Zonal Assistant Commissioner',  'zonal', 'ccmc_east',    null),
    ('west.zonal',          'West Zone AC (demo)',            'Zonal Assistant Commissioner',  'zonal', 'ccmc_west',    null),
    ('central.zonal',       'Central Zone AC (demo)',         'Zonal Assistant Commissioner',  'zonal', 'ccmc_central', null),
    ('south.field1',        'South Bill Collector 1 (demo)',  'Bill Collector',                'field', 'ccmc_south',   'revenue'),
    ('east.field1',         'East Bill Collector 1 (demo)',   'Bill Collector',                'field', 'ccmc_east',    'revenue'),
    ('west.field1',         'West Bill Collector 1 (demo)',   'Bill Collector',                'field', 'ccmc_west',    'revenue'),
    ('central.field1',      'Central Bill Collector 1 (demo)','Bill Collector',                'field', 'ccmc_central', 'revenue'),
    ('south.electrical1',   'South Electrical 1 (demo)',      'Junior Engineer (Electrical)',  'field', 'ccmc_south',   'electrical'),
    ('east.electrical1',    'East Electrical 1 (demo)',       'Junior Engineer (Electrical)',  'field', 'ccmc_east',    'electrical'),
    ('west.electrical1',    'West Electrical 1 (demo)',       'Junior Engineer (Electrical)',  'field', 'ccmc_west',    'electrical'),
    ('central.electrical1', 'Central Electrical 1 (demo)',    'Junior Engineer (Electrical)',  'field', 'ccmc_central', 'electrical')
) as u(username, name, title, role, zone_id, department)
where not exists (select 1 from users x where x.username = u.username);

-- 3b. demo work orders. One row per order: zone letter, number, department (r / e), kind, priority, created N days ago,
--     days given (Revenue 7, Electrical 14), visited / closed N days ago (null = not yet), status, answer, on site.
--     Due date = created day + days. All dates are relative to the day this migration ran (27 Nov 2026), so on later
--     days the open orders drift towards overdue, like real ones. Profiles (closed on time / closed / overdue now):
--     East 9/10, 0 overdue · North (with its 18 earlier orders) 9/11, 5 · Central 5/7, 2 · South 6/9, 2 · West 3/8, 4.
alter table work_orders add column if not exists demo_set text;

create temporary table d83_spec (z text, seq int, dept text, kind text, prio text, created_ago int, days int,
                                 visited_ago int, closed_ago int, status text, result text, onsite boolean) on commit drop;
insert into d83_spec values
    -- EAST: almost everything closed early or on time
    ('E', 1,'r','not_in_register','High',  27, 7, 24, 23,'closed','confirmed',true),
    ('E', 2,'r','extra_floor','Medium',    25, 7, 20, 19,'closed','confirmed',true),
    ('E', 3,'e','dark_stretch','High',     24,14, 15, 14,'closed','confirmed',true),
    ('E', 4,'r','use_change','Medium',     20, 7, 15, 14,'closed','confirmed',true),
    ('E', 5,'r','not_in_register','High',  18, 7, 12, 11,'no_issue','not_found',true),
    ('E', 6,'e','asset_not_in_register','Low',16,14, 6,  5,'closed','confirmed',true),
    ('E', 7,'r','bigger_area','Low',       14, 7,  4,  3,'closed','confirmed',true),
    ('E', 8,'r','not_in_register','High',  10, 7,  5,  4,'closed','confirmed',true),
    ('E', 9,'r','wrong_pin','Low',          8, 7,  3,  2,'closed','confirmed',true),
    ('E',10,'e','dark_stretch','Medium',    6,14,  2,  1,'closed','confirmed',true),
    ('E',11,'r','not_in_register','High',   3, 7,null,null,'assigned',null,null),
    ('E',12,'e','dark_stretch','High',      5,14,null,null,'assigned',null,null),
    ('E',13,'r','extra_floor','Medium',     6, 7,  1,null,'visited','confirmed',true),
    ('E',14,'r','use_change','Medium',      2, 7,null,null,'zone',null,null),
    -- SOUTH: middling; two overdue (a reminder, the zonal office)
    ('S', 1,'r','not_in_register','High',  28, 7, 23, 22,'closed','confirmed',true),
    ('S', 2,'r','extra_floor','Medium',    27, 7, 18, 17,'closed','confirmed',true),
    ('S', 3,'e','dark_stretch','High',     25,14, 13, 12,'closed','confirmed',true),
    ('S', 4,'r','use_change','Medium',     22, 7, 16, 15,'closed','confirmed',true),
    ('S', 5,'r','not_in_register','High',  19, 7,  9,  8,'closed','confirmed',false),
    ('S', 6,'e','asset_not_in_register','Low',15,14, 4,  3,'closed','confirmed',true),
    ('S', 7,'r','bigger_area','Low',       12, 7,  5,  4,'no_issue','not_found',true),
    ('S', 8,'r','not_in_register','High',   9, 7,  3,  2,'closed','confirmed',true),
    ('S', 9,'r','wrong_pin','Low',          7, 7,  1,  0,'closed','confirmed',true),
    ('S',10,'r','not_in_register','High',   9, 7,null,null,'assigned',null,null),
    ('S',11,'e','dark_stretch','High',     18,14,null,null,'assigned',null,null),
    ('S',12,'r','extra_floor','Medium',     4, 7,null,null,'assigned',null,null),
    ('S',13,'r','use_change','Medium',      6, 7,  1,null,'visited','unsure',false),
    ('S',14,'e','dark_stretch','Medium',    3,14,null,null,'zone',null,null),
    -- WEST: falling behind; four overdue (one at Head office)
    ('W', 1,'r','not_in_register','High',  30, 7, 20, 19,'closed','confirmed',true),
    ('W', 2,'r','extra_floor','Medium',    28, 7, 24, 23,'closed','confirmed',true),
    ('W', 3,'e','dark_stretch','High',     27,14, 10,  9,'closed','confirmed',true),
    ('W', 4,'r','use_change','Medium',     24, 7, 12, 11,'closed','confirmed',false),
    ('W', 5,'r','not_in_register','High',  20, 7, 14, 13,'closed','confirmed',true),
    ('W', 6,'e','asset_not_in_register','Low',18,14, 2,  1,'closed','confirmed',true),
    ('W', 7,'r','bigger_area','Low',       15, 7,  6,  5,'no_issue','not_found',false),
    ('W', 8,'r','not_in_register','High',  12, 7,  6,  5,'closed','confirmed',true),
    ('W', 9,'r','not_in_register','High',  16, 7,null,null,'assigned',null,null),
    ('W',10,'r','extra_floor','Medium',    13, 7,null,null,'assigned',null,null),
    ('W',11,'e','dark_stretch','High',     18,14,null,null,'zone',null,null),
    ('W',12,'r','wrong_pin','Low',          9, 7,null,null,'assigned',null,null),
    ('W',13,'r','use_change','Medium',      6, 7,null,null,'assigned',null,null),
    ('W',14,'e','dark_stretch','Medium',   12,14,null,null,'assigned',null,null),
    ('W',15,'r','not_in_register','High',   2, 7,null,null,'assigned',null,null),
    -- CENTRAL: fair; one order 8 days late (Head office), one visited but not closed
    ('C', 1,'r','not_in_register','High',  29, 7, 24, 23,'closed','confirmed',true),
    ('C', 2,'e','dark_stretch','High',     27,14, 15, 14,'closed','confirmed',true),
    ('C', 3,'r','extra_floor','Medium',    23, 7, 13, 12,'closed','confirmed',true),
    ('C', 4,'r','use_change','Medium',     21, 7, 16, 15,'closed','confirmed',true),
    ('C', 5,'r','not_in_register','High',  17, 7, 10,  9,'closed','confirmed',true),
    ('C', 6,'e','asset_not_in_register','Low',13,14, 4,  3,'closed','confirmed',true),
    ('C', 7,'r','bigger_area','Low',       11, 7,  5,  4,'no_issue','not_found',true),
    ('C', 8,'r','not_in_register','High',  15, 7,null,null,'assigned',null,null),
    ('C', 9,'r','wrong_pin','Low',          9, 7,  2,null,'visited','confirmed',false),
    ('C',10,'r','extra_floor','Medium',     5, 7,null,null,'assigned',null,null),
    ('C',11,'e','dark_stretch','High',      4,14,null,null,'assigned',null,null),
    ('C',12,'r','not_in_register','High',   3, 7,null,null,'zone',null,null),
    -- NORTH: four more closed orders next to its 18 earlier ones (two of them late)
    ('N', 1,'r','not_in_register','High',  20, 7, 15, 14,'closed','confirmed',true),
    ('N', 2,'r','extra_floor','Medium',    16, 7,  8,  7,'closed','confirmed',true),
    ('N', 3,'e','dark_stretch','High',     14,14,  3,  2,'closed','confirmed',true),
    ('N', 4,'r','use_change','Medium',     10, 7,  2,  1,'closed','confirmed',false);

create temporary table d83_wo on commit drop as
with s as (
    select sp.*, z.id as zone_id, z.name as zone_name,
           case sp.dept when 'r' then 'revenue' else 'electrical' end as department,
           (date_trunc('day', now() at time zone 'Asia/Kolkata') - make_interval(days => sp.created_ago)
               + interval '10 hours 20 minutes' + make_interval(mins => sp.seq * 17)) at time zone 'Asia/Kolkata' as created_at
    from d83_spec sp
    join zones z on z.corporation_id = 'ccmc' and upper(left(z.name, 1)) = sp.z and z.name <> 'Unassigned'
), w as (                                   -- one ward per order, spread over the zone's wards
    select s.*, wd.id as ward_id, wd.name as ward_name, wd.geom as ward_geom
    from s cross join lateral (
        select x.id, x.name, x.geom, count(*) over () as n, row_number() over (order by x.number) as k
        from wards x where x.zone_id = s.zone_id and x.geom is not null) wd
    where wd.k = 1 + ((s.seq * 7) % wd.n)
), b as (                                   -- a real OpenStreetMap building near the middle of that ward
    select w.*, bb.id as building_id, bb.pt
    from w cross join lateral (
        select o.id, st_pointonsurface(o.geom) as pt from osm_buildings o
        where o.city = 'coimbatore' and st_intersects(o.geom, w.ward_geom)
        order by o.geom <-> st_pointonsurface(w.ward_geom) offset (w.seq % 5) limit 1) bb
), r as (                                   -- its nearest named road
    select b.*, rd.name as street, st_closestpoint(rd.geom, b.pt) as road_pt
    from b cross join lateral (
        select o.name, o.geom from osm_roads o where o.city = 'coimbatore' and coalesce(o.name, '') <> ''
        order by o.geom <-> b.pt limit 1) rd
)
select r.*,
       'WO-' || r.z || '-' || lpad((case r.z when 'N' then 100 else 0 end + r.seq)::text, 4, '0') as number,
       case when r.kind = 'dark_stretch' then 'dark_stretch' when r.kind = 'asset_not_in_register' then 'asset' else 'building' end as object_type,
       case when r.kind in ('dark_stretch', 'asset_not_in_register') then 'demo_' || lower(r.z) || r.seq else r.building_id end as object_id,
       case when r.kind in ('dark_stretch', 'asset_not_in_register') then st_y(r.road_pt) else st_y(r.pt) end as lat,
       case when r.kind in ('dark_stretch', 'asset_not_in_register') then st_x(r.road_pt) else st_x(r.pt) end as lon,
       case r.kind
           when 'not_in_register' then 'Building not in the property register'
           when 'extra_floor' then (2 + r.seq % 2) || ' floors seen, ' || (1 + r.seq % 2) || ' in the register'
           when 'use_change' then 'Used as shop / business, register says house'
           when 'bigger_area' then 'Outline about ' || (120 + r.seq * 9) || ' m², register ' || (80 + r.seq * 4) || ' m²'
           when 'wrong_pin' then 'Register pin about ' || (12 + r.seq) || ' m from the building'
           when 'asset_not_in_register' then 'Streetlight not in the asset register'
           else 'Possible dark stretch, ' || (150 + r.seq * 37) || ' m: poles, but no streetlight seen' end as title,
       (select id from users u where u.username = lower(r.zone_name) || '.zonal') as zonal_id,
       (select id from users u where u.username = 'coimbatore.commissioner') as head_id,
       (select id from users u where u.username = lower(r.zone_name) || case r.dept when 'r' then '.field1' else '.electrical1' end) as field_id
from r;

insert into work_orders (number, corporation_id, zone_id, area_slug, department, kind, findings, object_type, object_id, street,
                         lat, lon, title, priority, priority_source, status, created_by, created_at, assigned_to, assigned_by,
                         assigned_at, due_date, field_result, field_note, visited_by, visited_at, gps_lat, gps_lon,
                         gps_accuracy_m, closed_at, updated_at, demo, demo_set, zone_assigned_by, zone_assigned_at, ward_id,
                         route_rule, onsite, onsite_m, due_backfilled)
select d.number, 'ccmc', d.zone_id, 'demo_scorecard', d.department, d.kind, array[d.kind], d.object_type, d.object_id, d.street,
       d.lat, d.lon, d.title, d.prio, 'demo data', d.status,
       case d.dept when 'e' then d.head_id else coalesce(d.zonal_id, d.head_id) end, d.created_at,
       case when d.status = 'zone' then null else d.field_id end,
       case when d.status = 'zone' then null else coalesce(d.zonal_id, d.head_id) end,
       case when d.status = 'zone' then null else d.created_at + interval '3 hours' end,
       (d.created_at at time zone 'Asia/Kolkata')::date + d.days,
       d.result, case when d.result is not null then 'Demo work order (D83 scorecard demo data).' end,
       case when d.visited_ago is not null then d.field_id end,
       case when d.visited_ago is not null then now() - make_interval(days => d.visited_ago, hours => 2) end,
       case when d.visited_ago is not null then d.lat + case when d.onsite then 0.00008 else 0.004 end end,
       case when d.visited_ago is not null then d.lon end,
       case when d.visited_ago is not null then 9 end,
       case when d.closed_ago is not null then now() - make_interval(days => d.closed_ago, hours => 1) end,
       now(), true, 'D83 scorecard',
       case d.dept when 'e' then d.head_id end, case d.dept when 'e' then d.created_at end,
       d.ward_id, case when d.status = 'zone' then 'needs a person: demo' else 'demo: ' || d.ward_name || ' · ' || initcap(d.department) end,
       d.onsite, case when d.visited_ago is not null then case when d.onsite then 9 else 445 end end, false
from d83_wo d
where not exists (select 1 from work_orders x where x.corporation_id = 'ccmc' and x.number = d.number);

-- their history (the property timeline and the audit-free demo trail): created, assigned, visited, closed
insert into work_order_events (work_order_id, at, user_id, user_name, action, from_status, to_status, details)
select w.id, e.at, e.uid, (select name from users where id = e.uid), e.action, e.from_s, e.to_s, e.details || '{"demo": true}'::jsonb
from work_orders w
cross join lateral (values
    (w.created_at, w.created_by, 'created', null::text, case when w.assigned_to is null then 'zone' else 'zone' end,
     jsonb_build_object('kind', w.kind, 'due_date', w.due_date::text, 'department', w.department), true),
    (w.assigned_at, w.assigned_by, 'assigned', 'zone', 'assigned', jsonb_build_object('assigned_to_id', w.assigned_to), w.assigned_at is not null),
    (w.visited_at, w.visited_by, 'visited', 'assigned', 'visited',
     jsonb_build_object('result', w.field_result, 'onsite', w.onsite, 'onsite_m', w.onsite_m, 'gps', true, 'has_note', true, 'has_photo', false),
     w.visited_at is not null),
    (w.closed_at, coalesce(w.assigned_by, w.created_by), w.status, 'visited', w.status, '{}'::jsonb, w.closed_at is not null)
) as e(at, uid, action, from_s, to_s, details, keep)
where w.demo_set = 'D83 scorecard' and e.keep
  and not exists (select 1 from work_order_events x where x.work_order_id = w.id);
