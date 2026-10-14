-- D69: sign-in and roles modelled on a Tamil Nadu city corporation (Corporation -> Zones -> Wards).
-- Head office sees its whole corporation, Zonal office its zone, Field only the review items assigned to it.
-- Passwords are bcrypt hashes; sessions are server-side (the cookie holds a random token, the table its SHA-256).

create table if not exists corporations (
    id          text primary key,                 -- 'ccmc'
    name        text not null,
    city        text not null                     -- the D53 city key (coimbatore, trichy, tiruppur, madurai)
);

create table if not exists zones (
    id             text primary key,              -- 'ccmc_north'
    corporation_id text not null references corporations(id) on delete cascade,
    name           text not null,                 -- 'North', 'Unassigned'
    ord            int not null default 0
);

create table if not exists users (
    id             serial primary key,
    username       text not null unique,
    name           text not null,
    title          text,                          -- 'Commissioner', 'Bill Collector', …
    role           text not null check (role in ('head', 'zonal', 'field')),
    corporation_id text not null references corporations(id),
    zone_id        text references zones(id),     -- null for Head office
    password_hash  text not null,
    active         boolean not null default true,
    created_at     timestamptz not null default now(),
    check (role = 'head' or zone_id is not null)
);

create table if not exists sessions (
    token_hash  text primary key,
    user_id     int not null references users(id) on delete cascade,
    created_at  timestamptz not null default now(),
    expires_at  timestamptz not null
);
create index if not exists sessions_user on sessions(user_id);

-- which zone an area belongs to (seeded from data/org/zones.json; Head office changes it in Settings)
create table if not exists area_zones (
    area_slug   text primary key,
    zone_id     text not null references zones(id),
    updated_at  timestamptz not null default now(),
    updated_by  int references users(id)
);

alter table review_items add column if not exists assigned_to int references users(id) on delete set null;
alter table review_items add column if not exists assigned_by int references users(id) on delete set null;
alter table review_items add column if not exists assigned_at timestamptz;
-- the signed-in user behind a decision (the typed reviewer name before D69 stays as it was in older rows)
alter table review_items add column if not exists reviewer_user_id int references users(id) on delete set null;
alter table review_events add column if not exists reviewer_user_id int references users(id) on delete set null;
create index if not exists review_items_assigned on review_items(assigned_to) where assigned_to is not null;

alter table corporations enable row level security;
alter table zones enable row level security;
alter table users enable row level security;
alter table sessions enable row level security;
alter table area_zones enable row level security;
