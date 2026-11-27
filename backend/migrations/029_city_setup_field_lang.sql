-- D87 (TEST DATABASE): the "Set up a city" wizard's progress card, and the field app's language per user.
--   1. city_setup: one row per corporation — what the wizard has done (outline kept, boundaries: automatic / manual and
--      their source, the last coverage check, staff added). Written by backend/app/citysetup.py; Head office only.
--   2. users.ui_lang: 'en' | 'ta' (null = the role's default: Tamil for field staff). Set from the field app's switch.

create table if not exists city_setup (
    corporation_id  text primary key references corporations(id) on delete cascade,
    data            jsonb not null default '{}'::jsonb,
    updated_at      timestamptz not null default now(),
    updated_by      int references users(id) on delete set null
);
alter table city_setup enable row level security;

alter table users add column if not exists ui_lang text check (ui_lang in ('en', 'ta'));
