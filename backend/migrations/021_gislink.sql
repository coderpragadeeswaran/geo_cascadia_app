-- D76 (branch gislink): personal read-only GIS access keys for the OGC API – Features link (/ogc).
-- The key itself is shown once and never stored: only its SHA-256 and its first characters (to recognise it in the list).
-- It reads what its user may read (Head office: the city; Zonal office: the zone; Field: nothing), for 30 days or until
-- revoked; a user switched off loses it at once (checked on every request).
create table if not exists gis_keys (
    id              serial primary key,
    user_id         int not null references users(id) on delete cascade,
    key_hash        text not null unique,
    prefix          text not null,
    label           text,
    created_at      timestamptz not null default now(),
    expires_at      timestamptz not null,
    revoked_at      timestamptz,
    last_used_at    timestamptz,
    is_test         boolean not null default false
);
create index if not exists gis_keys_user on gis_keys (user_id);
alter table gis_keys enable row level security;
