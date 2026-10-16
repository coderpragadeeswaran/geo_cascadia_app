-- D74 (branch landing): demo sessions (read only), Zonal "Request analysis", the ward border rule, zone edits.

-- 1. A demo session ("Try the demo" on the landing page): read only on the server, nothing it does is logged except
--    its one "demo session" row. Shorter than a normal session.
alter table sessions add column if not exists demo boolean not null default false;

-- 2. A zonal office asks Head office to analyse a street inside its zone: Requested -> Approved / Declined -> Done.
--    Approving never starts an analysis here; Head office runs the existing Analyse step itself.
create table if not exists analysis_requests (
    id              serial primary key,
    corporation_id  text not null references corporations(id) on delete cascade,
    zone_id         text not null references zones(id),
    ward_id         text references wards(id) on delete set null,
    requested_by    int references users(id) on delete set null,
    lat             double precision not null,
    lon             double precision not null,
    street          text,
    note            text,
    status          text not null default 'requested' check (status in ('requested', 'approved', 'declined', 'done')),
    decided_by      int references users(id) on delete set null,
    decided_at      timestamptz,
    decision_note   text,
    done_by         int references users(id) on delete set null,
    done_at         timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    is_test         boolean not null default false
);
create index if not exists analysis_requests_corp on analysis_requests (corporation_id, status);
create index if not exists analysis_requests_zone on analysis_requests (zone_id, status);
alter table analysis_requests enable row level security;

-- 3. The ward border rule (placement.BORDER_M): the nearest OTHER ward within that distance of a finding, and whether
--    its position is approximate (a business read from a sign). Such findings are never routed automatically.
alter table placements add column if not exists border_ward_id text references wards(id) on delete set null;
alter table placements add column if not exists border_m double precision;
alter table placements add column if not exists approximate boolean not null default false;

-- a work order waiting for its ward to be confirmed: why ('border' | 'approximate') and the wards offered;
-- the officer's choice (who, when)
alter table work_orders add column if not exists confirm_kind text check (confirm_kind in ('border', 'approximate'));
alter table work_orders add column if not exists confirm_wards text[];
alter table work_orders add column if not exists ward_confirmed_by int references users(id) on delete set null;
alter table work_orders add column if not exists ward_confirmed_at timestamptz;
