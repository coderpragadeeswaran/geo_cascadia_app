-- D85 (TEST DATABASE): the citizen self-check link ("Ask the owner") and the photo check's result for the field officer.
--   1. owner_checks: one secure link per property question. Only the SHA-256 of the token is stored (the link itself is
--      shown once, to the office that made it). 15 days, revocable, one work order (= one property). The owner's answer,
--      optional photo (a private storage path) and optional phone live here and are shown only to signed-in officers.
--   2. owner_check_rules: Head office's choice per corporation when an owner confirms: keep the visit at lower priority
--      (default, no row) or skip the field visit.
--   3. notifications: photo_result (the field officer hears the photo check's verdict), owner_reply (an owner disputed).

-- 1.
create table if not exists owner_checks (
    id              serial primary key,
    token_hash      text not null unique,
    ref             text not null unique,                 -- the reference number the owner sees, e.g. 'OC-7K3F9Q'
    work_order_id   int not null references work_orders(id) on delete cascade,
    corporation_id  text not null references corporations(id),
    zone_id         text references zones(id),
    status          text not null default 'sent' check (status in ('sent', 'opened', 'confirmed', 'disputed', 'revoked')),
    created_by      int references users(id) on delete set null,
    created_at      timestamptz not null default now(),
    expires_at      timestamptz not null,
    opened_at       timestamptz,
    answered_at     timestamptz,
    revoked_at      timestamptz,
    revoked_by      int references users(id) on delete set null,
    what            text[],                               -- disputed: floors | use | not_mine | other
    floors          int check (floors between 1 and 60),
    use_said        text check (use_said in ('shop', 'house', 'mixed', 'other')),
    note            text check (char_length(note) <= 500),
    photo_path      text,                                 -- private bucket; a 10-minute signed link for officers
    contact_phone   text check (char_length(contact_phone) <= 20),
    answer_hash     text,                                 -- the answering address (HMAC, never the address itself)
    is_test         boolean not null default false
);
create index if not exists owner_checks_wo on owner_checks (work_order_id, created_at desc);
alter table owner_checks enable row level security;

-- 2.
create table if not exists owner_check_rules (
    corporation_id  text primary key references corporations(id) on delete cascade,
    on_confirm      text not null check (on_confirm in ('lower_priority', 'skip_visit')),
    updated_by      int references users(id) on delete set null,
    updated_at      timestamptz not null default now()
);
alter table owner_check_rules enable row level security;

-- 3.
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
    check (kind in ('assigned', 'due_soon', 'overdue', 'escalated', 'verified', 'photo_check', 'sent_back',
                    'photo_result', 'owner_reply'));
