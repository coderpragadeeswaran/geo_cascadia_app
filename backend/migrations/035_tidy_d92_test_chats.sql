-- D92 tidy (TEST DATABASE): the D92 checks left assistant conversations behind. Nothing was confirmed, so no work order,
-- event or notification was made. Removed: every test-marked conversation (the question bank and the API checks send the
-- test-run marker) and the click-through scripts' own conversations of 28 Nov 2026 from 10:45 IST (web/scripts/
-- copilot-d92.ts, probe-ask.ts: two demo users, the scripted first questions). The owner's other conversations stay.
-- Messages go with their chat (on delete cascade). The audit log (hash-chained) is untouched: its "Ask: chat history
-- deleted" rows of the click-through stay as they were written.
delete from copilot_chats where is_test;
delete from copilot_chats
 where created_at >= timestamptz '2026-11-28 10:45:00+05:30' and created_at < timestamptz '2026-11-29 00:00:00+05:30'
   and title in ('Shops not in register', 'Possible dark stretches', 'Ward 29 la evlo kadai register la illa?',
                 'Overdue in my zone')
   and user_id in (select id from users where username in ('coimbatore.commissioner', 'north.zonal'));
