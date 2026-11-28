-- D91 tidy (TEST DATABASE): the assistant's question bank (tools/copilot_qbank.py, four runs: before / after × Nova /
-- built-in) and the D91 screenshot runs (web/scripts/copilot-shots.ts) left conversations behind. Nothing was confirmed,
-- so no work order, event or notification was made. Removed: every test-marked conversation (the bank sends the
-- test-run marker) and the screenshot runs' own conversations of 28 Nov 2026 (three demo users, the scripted first
-- questions). The owner's earlier conversations stay. Messages go with their chat (on delete cascade). The audit log
-- (hash-chained) is untouched.
delete from copilot_chats where is_test;
delete from copilot_chats
 where created_at >= timestamptz '2026-11-28 00:00:00+05:30' and created_at < timestamptz '2026-11-29 00:00:00+05:30'
   and title in ('Shops not in register', 'approve requests', 'Next job')
   and user_id in (select id from users where username in ('coimbatore.commissioner', 'north.zonal', 'north.field1'));
