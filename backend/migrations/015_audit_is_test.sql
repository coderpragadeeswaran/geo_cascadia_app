-- D70 follow-up: mark rows written by automated tests or test users (is_test). The Audit page and its CSV hide them by
-- default; Head office can show them. is_test is a label OUTSIDE the hash chain (the chain still covers every row and
-- verifies the same before and after this migration). From now on the API sets it when the row is written (a pytest.*
-- user, the test client, or a request carrying the server's test-run marker, e.g. tools/regression.py).
alter table audit_events add column if not exists is_test boolean not null default false;
create index if not exists audit_events_real on audit_events (id desc) where not is_test;

-- existing rows, by the test user names. The append-only trigger is switched off for this one statement only, inside
-- this migration's transaction, and only the new column changes.
alter table audit_events disable trigger audit_events_no_change;
update audit_events set is_test = true where user_name like 'pytest.%' and not is_test;
alter table audit_events enable trigger audit_events_no_change;
