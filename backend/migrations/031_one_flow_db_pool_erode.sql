-- 031 (TEST DATABASE, branch gislink, 27 Nov 2026)

-- Fix 1 (one analysis flow): an analysis request remembers what the map's Analyse flow picked (a clicked street with its
-- trimmed stretch / the rest of its name, or ward numbers), and the job Head office started from it.
alter table analysis_requests add column if not exists pick jsonb;
alter table analysis_requests add column if not exists job_id uuid references jobs(id) on delete set null;

-- Fix 3 (database connections): through Supabase's transaction pooler a session setting does not stay with the server
-- connection, so exact floats (coordinates must equal the JSON values, D6) are made the role's default as well. The API
-- also sets it per transaction there; on the session pooler it keeps setting it per connection as before.
do $$
begin
  execute format('alter role %I set extra_float_digits = 3', current_user);
exception when others then
  raise notice 'extra_float_digits role default not set: %', sqlerrm;
end $$;

-- Fix 4 (Erode sample): Erode was added on 27 Nov by the Platform admin's wizard with no outline (OpenStreetMap did not
-- answer). Retried on 27 Nov: OpenStreetMap answered and has no corporation boundary (admin_level 8) for Erode, so the
-- sample is removed: its Head office account (erode.commissioner: no work order, request, notification or GIS key), its
-- 5 zones, 60 wards (no shapes) and its setup row. The audit log (hash-chained) is untouched, so who added it and when
-- stays on record.
delete from sessions where user_id in (select id from users where corporation_id = 'erode_cmc');
delete from user_prefs where user_id in (select id from users where corporation_id = 'erode_cmc');
delete from users where corporation_id = 'erode_cmc'
   and not exists (select 1 from work_orders w where w.created_by = users.id or w.assigned_to = users.id);
delete from corporations where id = 'erode_cmc'
   and not exists (select 1 from users where corporation_id = 'erode_cmc');
