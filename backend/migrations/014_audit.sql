-- D70: the audit log. One append-only row per action in the app, traceable to a signed-in person (or to a sign-in attempt).
-- Like review_events: UPDATE, DELETE and TRUNCATE are refused by triggers. Tamper-evident: each row stores
-- row_hash = SHA-256(prev_hash + its own content), so a changed, removed or re-ordered row breaks the chain from there on
-- (backend/app/audit.py verify). The client address is never stored, only a keyed hash of it. No foreign keys on purpose:
-- the log outlives users, areas and review items.
create table if not exists audit_events (
  id              bigint primary key,                -- taken from audit_events_id_seq under the chain lock (gaps allowed)
  at              timestamptz not null,
  user_id         int,                               -- users.id; null for an unknown user name or a signed-out attempt
  user_name       text,                              -- users.username at the time
  role            text,                              -- head | zonal | field
  corporation_id  text,                              -- the person's corporation
  zone_id         text,                              -- the person's zone (null for Head office)
  action          text not null,                     -- e.g. 'review.decide', 'report.download', 'auth.login_failed'
  object_type     text,                              -- building | asset | unmapped | review_item | job | area | user | report | audit
  object_id       text,
  area            text,                              -- area slug, when the action is about one
  area_corporation_id text,                          -- the area's corporation and zone at the time (who may see the row)
  area_zone_id    text,
  result          text not null check (result in ('ok', 'denied', 'failed')),
  details         jsonb not null default '{}'::jsonb,-- short, never passwords / tokens / keys / register owner names
  client_hash     text,                              -- HMAC-SHA-256 of the client address (first 16 hex), never the address
  review_event_id bigint,                            -- review_events.id for a decision or an undo
  prev_hash       text not null,
  row_hash        text not null
);
create sequence if not exists audit_events_id_seq owned by audit_events.id;
create index if not exists audit_events_at on audit_events (at desc, id desc);
create index if not exists audit_events_corp on audit_events (corporation_id, id desc);
create index if not exists audit_events_area_corp on audit_events (area_corporation_id, id desc);
create index if not exists audit_events_zone on audit_events (zone_id, id desc);
create index if not exists audit_events_area_zone on audit_events (area_zone_id, id desc);
alter table audit_events enable row level security;

create or replace function audit_events_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'audit_events is append-only';
end $$;
drop trigger if exists audit_events_no_change on audit_events;
create trigger audit_events_no_change before update or delete on audit_events
  for each row execute function audit_events_append_only();
drop trigger if exists audit_events_no_truncate on audit_events;
create trigger audit_events_no_truncate before truncate on audit_events
  for each statement execute function audit_events_append_only();
