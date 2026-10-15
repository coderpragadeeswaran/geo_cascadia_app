-- geo-admin: exact city / zone / ward geography; automatic placement of findings and areas; wards for Field staff;
-- automatic work-order routing; the Platform admin role ("Add a city").
-- Every automatic choice is rule-based (a point inside a polygon, the longest length inside a polygon, an official
-- list); a missing input is stored as "no ward" with its reason, never guessed.

-- 1. Corporations: the outline (= the union of its wards where wards exist, else an approximate outline), its sources
alter table corporations add column if not exists outline geometry(MultiPolygon, 4326);
alter table corporations add column if not exists outline_kind text;          -- 'wards' | 'osm' | 'approximate'
alter table corporations add column if not exists outline_note text;          -- plain words for the app ("approximate outline")
alter table corporations add column if not exists wards_source text;          -- null = no ward boundaries (zones are manual)
alter table corporations add column if not exists gazette jsonb;              -- the Gazette No. 594 notification it follows
alter table corporations add column if not exists created_at timestamptz not null default now();
alter table corporations add column if not exists created_by int references users(id) on delete set null;
create index if not exists corporations_outline on corporations using gist (outline);

-- 2. Zones (= the Gazette's wards committees): their ward list and outline (the union of their wards)
alter table zones add column if not exists outline geometry(MultiPolygon, 4326);
alter table zones add column if not exists gazette_committee text;            -- 'Wards Committee-I'
alter table zones add column if not exists gazette_wards int[];               -- the ward numbers the Gazette lists
create index if not exists zones_outline on zones using gist (outline);

-- 3. Wards: number, zone (from the Gazette list), polygon and where it came from
create table if not exists wards (
    id              text primary key,                  -- 'ccmc_w029'
    corporation_id  text not null references corporations(id) on delete cascade,
    number          int not null,
    name            text,                              -- 'Ward 29'
    zone_id         text references zones(id) on delete set null,
    geom            geometry(MultiPolygon, 4326),      -- null: the Gazette lists the ward, no open shape exists
    source          text,                              -- 'OpenCity "Coimbatore Wards Map 2024"' | 'OpenStreetMap' | null
    source_url      text,
    source_date     date,
    licence_note    text,
    unique (corporation_id, number)
);
create index if not exists wards_geom on wards using gist (geom);
create index if not exists wards_zone on wards (zone_id);

-- 4. Placement: the ward and zone of every finding, from its exact position (recomputed by tools/place_findings.py and
--    when an area is delivered). rule: 'point in ward' | 'longest length in ward' | 'outside every ward' |
--    'no ward boundaries'. share = the fraction of a dark stretch's length inside its ward.
create table if not exists placements (
    area_slug    text not null,
    object_type  text not null check (object_type in ('building', 'asset', 'dark_stretch', 'business')),
    object_id    text not null,
    ward_id      text references wards(id) on delete set null,
    zone_id      text references zones(id) on delete set null,
    rule         text not null,
    share        double precision,
    placed_at    timestamptz not null default now(),
    primary key (area_slug, object_type, object_id)
);
create index if not exists placements_ward on placements (ward_id);

-- 5. An area's zone: how it was decided ('automatic from ward boundaries' | 'set by Head office' | 'seed file' |
--    'no ward boundaries'), and the share of its street length inside that zone
alter table area_zones add column if not exists rule text;
alter table area_zones add column if not exists share double precision;

-- 6. The wards a Field user covers (set by Head office or the zone's Zonal office)
create table if not exists user_wards (
    user_id  int not null references users(id) on delete cascade,
    ward_id  text not null references wards(id) on delete cascade,
    set_by   int references users(id) on delete set null,
    set_at   timestamptz not null default now(),
    primary key (user_id, ward_id)
);

-- 7. Work orders: the finding's ward and how the order was routed ("auto: Ward 29 · Revenue"), or why it needs a person
alter table work_orders add column if not exists ward_id text references wards(id) on delete set null;
alter table work_orders add column if not exists route_rule text;
alter table work_orders add column if not exists needs_person text;

-- 8. Platform admin: the team that runs the platform. No corporation, no zone; lists corporations, adds a city and its
--    first Head office user, nothing else (enforced by auth.POLICY). A temporary password must be changed at first sign-in.
alter table users drop constraint if exists users_role_check;
alter table users add constraint users_role_check check (role in ('head', 'zonal', 'field', 'platform'));
alter table users alter column corporation_id drop not null;
alter table users drop constraint if exists users_corporation_needed;
alter table users add constraint users_corporation_needed check (role = 'platform' or corporation_id is not null);
alter table users drop constraint if exists users_check;
alter table users add constraint users_check check (role in ('head', 'platform') or zone_id is not null);
alter table users add column if not exists must_change_password boolean not null default false;

alter table wards enable row level security;
alter table placements enable row level security;
alter table user_wards enable row level security;
