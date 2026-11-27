-- D88 tidy (TEST DATABASE): the platform-admin click-through ran the Staff step twice for Erode and made a second Head
-- office account, erode.commissioner2 (the app now refuses a second Head office account). Remove it; it never signed
-- in, made no work order, event or notification. erode.commissioner stays as Erode's Head office (the sample the
-- Platform admin's "Add a new corporation" made). The audit log (hash-chained) is untouched.
delete from sessions where user_id in (select id from users where username = 'erode.commissioner2');
delete from user_prefs where user_id in (select id from users where username = 'erode.commissioner2');
delete from users where username = 'erode.commissioner2'
   and not exists (select 1 from work_orders w where w.created_by = users.id or w.assigned_to = users.id);
