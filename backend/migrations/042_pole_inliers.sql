-- Pole capture (TEST DATABASE; backend/app/polecapture): the geometric check of a comparison — SIFT + RANSAC inliers
-- between the new photo's surroundings and the previous photo's (few inliers: another place, "Pole not found here").
-- Schema only: no row is added or changed here.
alter table pole_comparisons add column if not exists inliers int;
