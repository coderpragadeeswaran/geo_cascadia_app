-- D86 tidy (TEST DATABASE): the D86 click-through made owner links on five North building orders to check the new
-- message and the owner page's comparison (WO-N-0003 extra floor, WO-N-0004 use change, WO-N-0006 wrong pin,
-- WO-N-0012 not in register, WO-N-0032 bigger area) and "Ask again" on WO-N-0003. Remove those links and their
-- "Owner asked" / "Owner opened" / "link cancelled" events, so every order is as migration 027 left it: WO-N-0032's
-- sample answer (OC-9KXGN6, owner confirmed) is its latest link again; WO-N-0001's (OC-UNQBXZ) was not touched.
-- Link creation changes no priority or status; no notification is made for it. The audit log (hash-chained) is untouched.

create temporary table d86_tidy (number text primary key) on commit drop;
insert into d86_tidy values ('WO-N-0003'), ('WO-N-0004'), ('WO-N-0006'), ('WO-N-0012'), ('WO-N-0032');

delete from work_order_events e using work_orders w, d86_tidy t
 where e.work_order_id = w.id and w.number = t.number and e.at >= '2026-11-27 05:00+00'
   and e.action in ('owner_link_sent', 'owner_opened', 'owner_link_revoked')
   and coalesce(e.details->>'ref', '') not in ('OC-UNQBXZ', 'OC-9KXGN6');
delete from owner_checks o using work_orders w, d86_tidy t
 where o.work_order_id = w.id and w.number = t.number and o.created_at >= '2026-11-27 05:00+00'
   and o.ref not in ('OC-UNQBXZ', 'OC-9KXGN6') and o.status in ('sent', 'opened', 'revoked');

-- An earlier open link that the click-through's new link cancelled (WO-N-0006 OC-4NEKXV, made by north.zonal) is open
-- again, as it was: "sent", or "opened" if the owner had opened it.
update owner_checks o set status = case when o.opened_at is not null then 'opened' else 'sent' end,
       revoked_at = null, revoked_by = null
  from work_orders w, d86_tidy t, users u
 where o.work_order_id = w.id and w.number = t.number and o.status = 'revoked' and o.revoked_at >= '2026-11-27 05:00+00'
   and o.revoked_by = u.id and u.username = 'coimbatore.commissioner' and o.created_at < '2026-11-27 05:00+00';
