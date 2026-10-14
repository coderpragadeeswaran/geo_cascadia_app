-- D68 step 1: "fresh run from the app" stored per area by the loader (app/freshrun.py: job id OR live_run.json /
-- worker_run.json), so the database and offline mode answer the same. Existing rows: true where a job made the area;
-- tools/fresh_run_flag.py then sets the file-based ones (that column only).
alter table areas add column if not exists fresh_run boolean not null default false;
update areas set fresh_run = true where source_job_id is not null;
