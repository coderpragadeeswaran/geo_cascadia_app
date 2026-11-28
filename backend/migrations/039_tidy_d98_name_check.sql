-- D98 (TEST DATABASE): tidy after the live check of the Tamil street names. One transliteration was stored by the first
-- check run with an earlier word rule ("Cross" -> "குறுக்குத் தெரு", which then doubled the road word). It is removed
-- here; the field app makes it again, with the final rule ("2வது குறுக்கு சாலை"), the next time the name is shown.
-- Only this reference cache row is touched (not an audited object).

delete from place_names_ta where key = '2nd cross road' and source = 'transliteration' and name_ta = '2வது குறுக்குத் தெரு சாலை';
