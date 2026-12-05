# Labelling protocol (written before labelling; Claude Code labels by viewing each review image)

- **Correct box** = the numbered building box that mainly shows the orange (target) building's visible front: the target
  is the largest part of that box. If two boxes both show it, the one that shows more of it. A box that spans the target
  plus neighbours still counts when the target is its largest part.
- **none** = no numbered box mainly shows the target (it is hidden, out of the photo, or only a sliver / a wall in front
  of it is boxed, or every box is mostly another building).
- **cant_tell** = I can't match the target outline to what is in the photo with reasonable confidence.
- I use the photo, the map (camera, field of view with image columns x0…x640, outline shapes and distances) and the
  target's text (use, floors, sign text). No method's choice is shown in the image, and M0's choice is not looked up while
  labelling.
- Labels are saved to labels.csv (n, label, confidence high/medium, note). The test half's labels are written in the same
  pass as the development half's, before any method is run.
- Amendment while labelling item 015 (before any method was run): when two boxes both mainly show the target (e.g. the
  whole front and its ground-floor shop), both are correct: the label lists them ("2;3"). A method choosing either is right.
