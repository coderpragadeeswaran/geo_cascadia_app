#!/bin/bash
# bash fw_loop.sh <tag> <seconds to keep going>: one fake worker that claims queued jobs one after another
# (worker/fake_worker.py unchanged: one job per call, --seconds 3 of fake analysis, Tiruppur replay as the result).
APP="/c/full project/projects - Copy/geo-cascadia-app"
cd "$APP"
export PYTHONIOENCODING=utf-8   # fake_worker prints "✓": a piped Windows console (cp1252) would crash it
END=$(( $(date +%s) + $2 ))
LOG="/c/full project/loadtest/out/fw_$1.log"
while [ $(date +%s) -lt $END ]; do
  echo "--- $(date +%s.%N) start" >> "$LOG"
  backend/.venv/Scripts/python -u worker/fake_worker.py --backend http://127.0.0.1:8000 --seconds 3 --wait 4 >> "$LOG" 2>&1
  rc=$?; echo "--- $(date +%s.%N) exit $rc" >> "$LOG"; [ $rc -ne 0 ] && sleep 10   # back off after a crash (API offline)
done
