-- D68: Overture Maps (open data, not an official register) per analysed area: its box + 300 m (tools/import_overture.py).
-- Only what the app uses: building outlines (+ main source dataset) and places (name, category, confidence, point).
set search_path = public, extensions;

create table if not exists overture_releases (
  area_id  integer primary key references areas(id) on delete cascade,
  release  text not null,
  fetched  date not null,
  box      geometry(Polygon, 4326) not null,
  rows     jsonb not null
);

create table if not exists overture_buildings (
  area_id  integer not null references areas(id) on delete cascade,
  id       text not null,
  source   text,                              -- OpenStreetMap / Microsoft ML Buildings / Google Open Buildings / Esri …
  geom     geometry(MultiPolygon, 4326) not null,
  primary key (area_id, id)
);
create index if not exists overture_buildings_geom on overture_buildings using gist (geom);

create table if not exists overture_places (
  area_id          integer not null references areas(id) on delete cascade,
  id               text not null,
  name             text,
  basic_category   text,
  category         text,                      -- taxonomy primary
  hierarchy        text,                      -- taxonomy hierarchy, ' > ' joined
  confidence       real,
  operating_status text,
  source           text,
  geom             geometry(Point, 4326) not null,
  primary key (area_id, id)
);
create index if not exists overture_places_geom on overture_places using gist (geom);

alter table overture_releases enable row level security;
alter table overture_buildings enable row level security;
alter table overture_places enable row level security;
