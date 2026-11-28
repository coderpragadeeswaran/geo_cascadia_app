-- D93 tidy (TEST DATABASE): the D93 question-bank runs (built-in and Nova, 28 Nov 2026) left test-marked assistant
-- conversations; nothing was confirmed, so no work order, event or notification was made. The click-through
-- (web/scripts/d93-checks.ts) added Field users named pytest.d93.<n> through Settings → Add user: they are switched off
-- (kept, so audit rows still name them). Its GIS keys were revoked by the script itself. Hosur City Municipal Corporation
-- (added by the "Find and add" check) stays: it is a real Gazette corporation, set up honestly (outline not found).
-- The audit log (hash-chained) is untouched.
delete from copilot_chats where is_test;
update users set active = false where username like 'pytest.d93.%' and active;
