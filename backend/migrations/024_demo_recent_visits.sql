-- D83 (TEST DATABASE, demo data): move the visits of three D83 demo orders that were recorded "1 day ago" to a few
-- hours before this migration ran, so the morning briefing ("Today": visits done, visits flagged since your last
-- visit) has something to show on the demo. Only rows marked demo_set = 'D83 scorecard'; their events follow.
--   WO-E-0013 (East, answered Yes on site), WO-S-0013 (South, "Not sure", off site = flagged),
--   WO-S-0009 (South, closed today after a visit this morning)
with moved(number, hours) as (values ('WO-E-0013', 5), ('WO-S-0013', 3), ('WO-S-0009', 7)),
upd as (
    update work_orders w set visited_at = now() - make_interval(hours => m.hours), updated_at = now()
    from moved m
    where w.number = m.number and w.corporation_id = 'ccmc' and w.demo_set = 'D83 scorecard'
    returning w.id, w.visited_at
)
update work_order_events e set at = u.visited_at
from upd u where e.work_order_id = u.id and e.action = 'visited';
