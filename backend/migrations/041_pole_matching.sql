-- Pole capture, Part 3 (TEST DATABASE; backend/app/polecapture): recognising saved poles in new photos, and comparing.
--   pole_detections   + each pole box's own features (CLIP pole-crop and context vectors, lamp flag, left-to-right order),
--                       its estimated position, and the decision made for it (new / match / qr) with its scores
--   poles             + soft delete, the fused position count, the last check (date, verdict, score)
--   pole_captures     + capture / recheck (the pole being re-checked)
--   pole_comparisons  one row per matched pole per new photo (or "not found" on a re-check)
-- Schema only: no row is added or changed here (the features of saved poles are back-filled by the app).

create extension if not exists vector with schema extensions;

alter table pole_detections
  add column if not exists crop_emb       vector(512),
  add column if not exists ctx_emb        vector(512),
  add column if not exists emb_model      text,
  add column if not exists lamp           boolean,
  add column if not exists order_lr       int,
  add column if not exists geom           geometry(Point, 4326),
  add column if not exists uncertainty_m  double precision,
  add column if not exists distance_m     double precision,
  add column if not exists distance_kind  text,
  add column if not exists bearing_deg    double precision,
  add column if not exists decision       text check (decision in ('new', 'match', 'none')),
  add column if not exists decided_by     text check (decided_by in ('auto', 'officer', 'qr')),
  add column if not exists auto_kind      text check (auto_kind in ('strong', 'ask', 'new', 'qr')),
  add column if not exists score          double precision,
  add column if not exists scores         jsonb;
create index if not exists pole_detections_pole on pole_detections (pole_id, capture_id desc);
create index if not exists pole_detections_ctx on pole_detections using hnsw (ctx_emb vector_cosine_ops);

alter table poles
  add column if not exists deleted_at      timestamptz,
  add column if not exists deleted_by      int references users(id),
  add column if not exists observations    int not null default 1,
  add column if not exists last_checked_at timestamptz,
  add column if not exists last_verdict    text check (last_verdict in ('no_change', 'minor_change', 'changed', 'not_found')),
  add column if not exists last_score      int;

alter table pole_captures
  add column if not exists kind            text not null default 'capture' check (kind in ('capture', 'recheck')),
  add column if not exists recheck_pole_id text references poles(id);

create table if not exists pole_comparisons (
  id               bigserial primary key,
  pole_id          text not null references poles(id),
  capture_id       bigint not null references pole_captures(id),
  detection_id     bigint references pole_detections(id),      -- null: not found
  prev_detection_id bigint references pole_detections(id),
  crop_sim         double precision,
  ctx_sim          double precision,
  lamp_before      boolean,
  lamp_now         boolean,
  score            int,                                         -- similarity score 0..100 (not a percentage of change)
  verdict          text not null check (verdict in ('no_change', 'minor_change', 'changed', 'not_found')),
  reasons          text[] not null default '{}',
  created_by       int not null references users(id),
  created_at       timestamptz not null default now()
);
create index if not exists pole_comparisons_pole on pole_comparisons (pole_id, created_at desc);
alter table pole_comparisons enable row level security;
