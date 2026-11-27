-- D90 tidy (TEST DATABASE): the assistant's live checks left two test-marked work orders (WO-N-0105, WO-N-0106: "send
-- them to North zone" for the two Sakthi Main Road shops, confirmed with the test-run marker; one got an owner link for
-- the owner-page check). The one-open-order rule does not look at the test flag, so they would block a real order for
-- those shops. Their events, notifications and owner link go with them (on delete cascade). The conversations of the
-- check runs are removed too, so every user starts with an empty "Earlier chats". The audit log (hash-chained) is untouched.
delete from work_orders where is_test and number in ('WO-N-0105', 'WO-N-0106');
delete from copilot_chats;
