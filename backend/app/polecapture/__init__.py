"""Pole capture (a separate module, Part 1): a field officer photographs a pole with the phone; the production detector
(YOLOv8s v8s_640_s2, the Phase 1 pipeline's weights) finds the poles and lamp heads in the photo on this computer's CPU.

Part 1 saves nothing: the photo is read in memory, the boxes go back to the phone, and the last result per user is kept
in memory only (`LAST`). Its own access rule is added to auth.POLICY here (field staff only), so no existing file holds
any of this module's rules."""
from .router import router  # noqa: F401
