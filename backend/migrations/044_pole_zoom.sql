-- Pole capture (TEST DATABASE; backend/app/polecapture): the zoom a photo was taken at (the camera's own zoom, or the
-- digital centre crop) and which; the field of view is divided by it for the pole positions (positions.fovs).
-- Schema only: no row is added or changed here.
alter table pole_captures add column if not exists zoom double precision not null default 1;
alter table pole_captures add column if not exists zoom_kind text check (zoom_kind in ('camera', 'digital'));
