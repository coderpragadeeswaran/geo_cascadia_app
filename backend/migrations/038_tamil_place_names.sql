-- D98 (TEST DATABASE): Tamil street and place names for the field app (backend/app/tamilnames.py).
--   place_names_ta: one row per English street / place name (key = the name in lower case, spaces tidied). The Tamil
--     name is OpenStreetMap's own `name:ta` where OSM has one (source 'osm'), else a Tamil-script transliteration made
--     once, the first time the name is shown, and kept (source 'transliteration'). An OSM name replaces a stored
--     transliteration; nothing replaces an OSM name.
--   place_names_ta_osm: one row per covered map city whose OSM Tamil names were fetched (Overpass, once).
--   Schema only: no row is added or changed here. A reference cache (like the Overpass cache), not an audited object.

create table if not exists place_names_ta (
  key        text primary key,
  name_en    text not null,
  name_ta    text not null,
  source     text not null check (source in ('osm', 'transliteration')),
  osm_ways   int,
  made_at    timestamptz not null default now()
);
alter table place_names_ta enable row level security;

create table if not exists place_names_ta_osm (
  city       text primary key,
  fetched_at timestamptz not null default now(),
  names      int not null default 0
);
alter table place_names_ta_osm enable row level security;
