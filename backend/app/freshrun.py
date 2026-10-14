"""D68 step 1: ONE rule for "a fresh run from the app" vs "a resumed run", used by the database store, the offline
JSON store and the loader. Before, the database said fresh only with a job id (areas.source_job_id) and offline mode
only with live_run.json, so an area loaded from files (Ward 29's D64 re-run, the streets analysed from the app) showed
"resumed run, not representative" from the database but not offline.

Fresh = the area was made by a worker job (job id) OR its folder carries the worker's run record (live_run.json or
worker_run.json, written only by a delivered worker job). Otherwise resumed (Trichy, Tiruppur, the Sep Ward 29)."""
import os

RUN_FILES = ("live_run.json", "worker_run.json")


def is_fresh_run(folder, job_id=None):
    if job_id:
        return True
    return bool(folder) and any(os.path.isfile(os.path.join(folder, f)) for f in RUN_FILES)
