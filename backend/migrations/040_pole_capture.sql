-- Pole capture, Part 2 (TEST DATABASE; backend/app/polecapture): a field officer's photo of poles and the poles saved
-- from it. Separate tables, used only by the Pole capture module. Schema only: no row is added or changed here.
--   pole_captures   one row per saved photo: the officer, the phone's readings at the shutter, the photo's path
--   pole_detections every box the detector found in that photo (poles and lamp heads), kept or unticked
--   poles           one NEW pole per ticked pole box (never merged), with its own id POLE-<CODE>-000001
--   pole_counters   the running number per corporation code
-- Photos and crops are JPEG files outside git (POLE_PHOTOS_DIR); only their paths are stored.

create table if not exists pole_captures (
  id              bigserial primary key,
  corporation_id  text not null references corporations(id),
  zone_id         text,
  user_id         int not null references users(id),
  captured_at     timestamptz,                         -- the phone's clock at the shutter
  saved_at        timestamptz not null default now(),
  geom            geometry(Point, 4326),               -- the phone's GPS (null when it had none)
  gps_accuracy_m  double precision,
  heading_deg     double precision,                    -- where the back camera pointed, clockwise from north
  heading_source  text,
  pitch_deg       double precision,                    -- the camera's tilt above (+) / below (-) the horizon
  alpha           double precision, beta double precision, gamma double precision,
  orientation     text check (orientation in ('upright', 'sideways', 'upside_down', 'unknown')),
  rotation_deg    int,                                 -- how far the photo was turned to stand upright (0/90/180/270)
  width           int not null, height int not null,   -- the stored (upright) photo
  hfov_deg        double precision, vfov_deg double precision,
  photo_path      text not null,
  model           text,
  detect_seconds  double precision
);
create index if not exists pole_captures_geom on pole_captures using gist (geom);
create index if not exists pole_captures_user on pole_captures (user_id, id desc);
alter table pole_captures enable row level security;

create table if not exists poles (
  id              text primary key,                    -- POLE-CBE-000001
  corporation_id  text not null references corporations(id),
  code            text not null,
  seq             int not null,
  capture_id      bigint not null references pole_captures(id),
  geom            geometry(Point, 4326),
  uncertainty_m   double precision,
  distance_m      double precision,                    -- from the camera
  distance_kind   text check (distance_kind in ('measured', 'capped', 'estimated_base_not_visible', 'no_gps')),
  bearing_deg     double precision,                    -- camera -> pole; null = no direction
  direction_kind  text check (direction_kind in ('compass', 'no_direction')),
  conf            double precision,
  x1 double precision, y1 double precision, x2 double precision, y2 double precision,
  crop_path       text,
  created_by      int not null references users(id),
  created_at      timestamptz not null default now(),
  unique (code, seq)
);
create index if not exists poles_geom on poles using gist (geom);
create index if not exists poles_creator on poles (created_by, created_at desc);
alter table poles enable row level security;

create table if not exists pole_detections (
  id              bigserial primary key,
  capture_id      bigint not null references pole_captures(id),
  cls             text not null check (cls in ('pole', 'lamp_head')),
  n               int not null,                        -- Pole 1, Pole 2 ... left to right in the photo
  conf            double precision not null,
  x1 double precision not null, y1 double precision not null, x2 double precision not null, y2 double precision not null,
  kept            boolean not null,                    -- ticked when saved (lamp heads: false, they are not poles)
  pole_id         text references poles(id)
);
create index if not exists pole_detections_capture on pole_detections (capture_id);
alter table pole_detections enable row level security;

create table if not exists pole_counters (
  code            text primary key,
  last            int not null default 0
);
alter table pole_counters enable row level security;
