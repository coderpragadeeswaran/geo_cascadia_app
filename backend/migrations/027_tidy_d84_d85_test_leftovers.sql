-- D85 tidy (TEST DATABASE): the D84 / D85 click-throughs left four North orders in a test state (repeated field visits
-- sent back, owner links on all four, priorities moved). Make them a realistic sample:
--   WO-N-0001: owner DISPUTED with a photo (link OC-UNQBXZ kept; priority High, as before) — its test visits removed
--   WO-N-0032: owner CONFIRMED (link OC-9KXGN6 kept; priority Low, as before)
--   WO-N-0006, WO-N-0010: back to their normal state — no owner link, no test visits, original priority and source
--     (from the Ward 29 review queue: 0006 Low "review priority 5", 0010 High "review priority 1")
-- Only work-order rows, their events, owner links and notifications change. The audit log (hash-chained) is untouched:
-- it keeps the record of what the click-throughs did. Stored test photos stay in the private bucket, unreferenced.

create temporary table d85_tidy (number text primary key, keep_owner boolean, priority text, priority_source text) on commit drop;
insert into d85_tidy values
    ('WO-N-0001', true,  'High', 'owner disputed (higher)'),
    ('WO-N-0032', true,  'Low',  'owner confirmed (lower)'),
    ('WO-N-0006', false, 'Low',  'review priority 5'),
    ('WO-N-0010', false, 'High', 'review priority 1');

-- 1. the click-throughs' field visits (27 Nov): visited / photo checked / sent back / approved events and their traces
delete from work_order_events e using work_orders w, d85_tidy t
 where e.work_order_id = w.id and w.number = t.number and e.at >= '2026-11-27'
   and e.action in ('visited', 'photo_checked', 'sent_back', 'photo_approved');
delete from notifications n using work_orders w, d85_tidy t
 where n.work_order_id = w.id and w.number = t.number and n.at >= '2026-11-27'
   and n.kind in ('verified', 'photo_check', 'photo_result', 'sent_back');
update work_orders w set field_photo = null, field_result = null, field_note = null, field_details = null,
       visited_by = null, visited_at = null, onsite = null, onsite_m = null, field_client_id = null, photo_taken_at = null,
       gps_lat = null, gps_lon = null, gps_accuracy_m = null, proof_status = null, proof_score = null, proof_reason = null,
       proof_floors_system = null, proof_views = null, proof_checked_at = null, weak_gps = false, front_m = null,
       proof_review = null, proof_reviewed_by = null, proof_reviewed_at = null
  from d85_tidy t
 where w.number = t.number and w.status in ('assigned', 'zone');

-- 2. owner links: only the sample answer is kept on 0001 / 0032; everything on 0006 / 0010 goes (incl. "Ask again")
delete from owner_checks o using work_orders w, d85_tidy t
 where o.work_order_id = w.id and w.number = t.number
   and (not t.keep_owner or o.ref not in ('OC-UNQBXZ', 'OC-9KXGN6'));
delete from work_order_events e using work_orders w, d85_tidy t
 where e.work_order_id = w.id and w.number = t.number
   and e.action in ('owner_link_sent', 'owner_opened', 'owner_confirmed', 'owner_disputed', 'owner_link_revoked')
   and (not t.keep_owner or coalesce(e.details->>'ref', '') not in ('OC-UNQBXZ', 'OC-9KXGN6'));
delete from notifications n using work_orders w, d85_tidy t
 where n.work_order_id = w.id and w.number = t.number and n.kind = 'owner_reply' and not t.keep_owner;

-- 3. priority as a real order would have it
update work_orders w set priority = t.priority, priority_source = t.priority_source, updated_at = now()
  from d85_tidy t where w.number = t.number;
