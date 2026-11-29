-- Pole capture (TEST DATABASE; backend/app/polecapture): a pole box the officer marked by hand on the photo (the detector
-- missed it): "marked by officer", no detector confidence (shown as "manual"). Schema only: no row is added or changed.
alter table pole_detections add column if not exists manual boolean not null default false;
alter table poles add column if not exists manual boolean not null default false;
