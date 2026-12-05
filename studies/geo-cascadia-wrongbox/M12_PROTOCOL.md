# M12 (Nova Lite tie-break) — protocol fixed before the test half was scored

- Base method: "all geometric (M1-M10)", parameters frozen on dev (methods.json).
- An item is "uncertain" when the base says none, or the gap between its best and second-best box score is < 0.15.
  Fixed now, not tuned.
- Sent to Nova Lite (apac.amazon.nova-lite-v1:0, ap-south-1, the pipeline's model): the photo with ONLY the numbered
  building boxes drawn (no map, no method's choice) and a plain description of the target from the run's data: distance
  from the camera, where it is in the photo (image columns of its visible part, as left / centre / right), number of floors
  (if known), use (if known), sign text (if read), outline size. Question: "Which numbered box shows this building? Answer
  with the number only, or 'none' if no box shows it." temperature 0.
- Final answer for uncertain items = Nova's number if it is one of the boxes; "none" -> none; anything else -> abstain.
  Certain items keep the base answer.
- Cost: tokens x the pipeline's Nova Lite prices (0.06 / 0.24 USD per million input / output tokens).
