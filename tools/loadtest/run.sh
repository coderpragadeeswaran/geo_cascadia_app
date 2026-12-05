#!/bin/bash
# bash run.sh <RUN>   (API already started with start_api.ps1 and warmed with warm.py)
cd "/c/full project/loadtest"
RUN=$1
"/c/full project/projects - Copy/geo-cascadia-app/backend/.venv/Scripts/python" -u monitor.py $RUN "out/api_$RUN.log" > out/monitor_$RUN.out 2>&1 &
MON=$!
RUN=$RUN STEPS=${STEPS:-50,100,200,400,800} MEAS_S=${MEAS_S:-85} SPAWN=${SPAWN:-4} .venv/Scripts/locust -f locustfile.py --headless --host http://127.0.0.1:8000 --csv out/$RUN --only-summary > out/locust_$RUN.out 2>&1
touch out/END_$RUN
wait $MON
echo "run $RUN finished"; cat out/steps_$RUN.jsonl | cut -c1-400
