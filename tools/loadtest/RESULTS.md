# GEO-CASCADIA Phase 2 — Load & scale, measured (27 Nov 2026)

**Setup:** the laptop (Ryzen 3 7320U, 8 GB RAM) and the **free Supabase test project**, reached over the laptop's Wi-Fi.
This is not a production server. No code was changed, and no Google or Amazon Nova calls were made. Full tables and sources
are in `study_docs\phase2\P2_04_code_change_qa.md` §7.

## 1. Officers at once (Locust)

The mix: Head office : Zonal office : Field = 1 : 3 : 6, waiting 3–8 s between actions, mostly reads (map, building drawer,
work orders, timeline, scorecard, notifications, Today briefing, My jobs).

| | 1 API worker | 4 API workers |
|---|---|---|
| Max officers with p95 < 1 s | none (p95 ≈ 2.1 s already at 10) | none |
| **Max officers with p95 < 3 s, errors ≤ 2 %** | **10** (p50 0.69 s, p95 2.15 s, 0 % errors) | **20** (p50 0.72 s, p95 2.05 s, 1.3 % errors) |
| Breaking step | 20 officers | 30 officers |
| API CPU at the limit | ≤ 28 % of one core | ≤ 54 % across 4 processes |

- **The bottleneck is database connections, not CPU.** On an open connection, each query takes 100–200 ms from the laptop
  to Supabase. But this Wi-Fi drops many *new* connections (2 in 5 TCP connects to the pooler timed out; ping showed 0 % loss).
  The API keeps 4 idle connections per process. Above that, each request opens a new one, a stall of 6 s or more switches
  the API to its offline copy for 30 s, and the free session pooler also refused clients ("pooler connection limit").
- **4 workers doubled the users** (16 pooled connections instead of 4), and no more than that.
- **CPU-only ceiling (estimate, not tested):** about 20 ms of CPU per request → about 220 officers per API worker.

## 2. Real need: Coimbatore (assumption)

Head office 10 + 5 zonal offices × 8 + 100 wards × 3 field staff = **350 users**. With **30–40 % online at peak → 105–140
at once**.

- **Laptop + free Supabase over Wi-Fi: 0.1× (1 worker) to 0.2× (4 workers) of that peak. Not enough.**
- With the API next to the database (estimate): 4 workers ≈ 880 officers ≈ **6–8× the peak**.

## 3. Analysis queue (fake worker: no Google, no Nova)

- **100 jobs at once, across all 5 zones:** 100 / 100 accepted. Every rule held: zonal → 403, area too big → 422, other
  city → 403, a second real job → 409, the $2 cost cap stored on each job, and the cost-cap pause → needs Head office
  approval (zonal 403).
- **Officer screens with the queue full:** p50 0.6–0.7 s, the same as before; 0 failed.
- **Throughput:** 1 fake worker **1.3 jobs/min** · 3 fake workers **3.0 jobs/min**.
- **Processed twice: never.** 15 jobs done → 15 areas, each by one worker. Progress never went backwards, and claims followed
  creation order.
- **Clean-up:** the database is back exactly as before (0 jobs, 12 areas, 1,022 buildings).

## 4. Whole city: Coimbatore, 3,938 km of streets (OSM, inside the 100 wards)

The basis is the Ward 29 run (8 Oct 2026, AWS g4dn.xlarge T4): 4.83 km, 1,343 photos, 9.8 min. Per km: 278 photos and
2.03 GPU-minutes.

| | 1 GPU | 4 GPUs | 8 GPUs |
|---|---|---|---|
| Time (non-stop) | 133 h ≈ 5.6 days | 33 h ≈ 1.4 days | 17 h |
| Google Street View (1.09 M photos × $0.007) | $7,665 | $7,665 | $7,665 |
| Google Places (112 k calls × $0.032) | $3,574 | $3,574 | $3,574 |
| Amazon Nova Lite | $49 | $49 | $49 |
| EC2 (133 GPU-h × $0.579) | $77 | $77 | $77 |
| **Total (list prices)** | **≈ $11,370 — Google ≈ 98 %** | same | same |

More GPUs cut the time, not the cost. These are list prices, before Google's volume tiers and free allowance. The street
length is an upper bound, because not every lane has Street View.

## 5. What production changes

1. Run the API in the same region as the database (EC2 Mumbai, as in Phase 1), which removes the 100–200 ms round trips and
   the stalled connects.
2. Use a bounded connection pool that waits instead of opening a connection per request. Retry instead of the 30 s offline
   switch. Fix the three HTTP 500s found (`wo_list`, `notifications_get`, `field_start`).
3. Use the transaction pooler or a paid database with a bigger pool, plus PgBouncer.
4. Run more API workers or instances behind nginx, with shared state (rate limits, session cache).
5. Add more GPU workers: raise the EC2 quota and lift the "one street at a time" rule, keeping the per-job cost cap.

---
*Re-run: the scripts in this folder (`locustfile.py`, `run.sh`, `monitor.py`, `queue_test.py`, `fw_loop.sh`). The Locust venv
was removed; recreate it with `py -3.12 -m venv .venv` and `.venv\Scripts\pip install locust`, then run
`setup_sessions.py` first. Raw results are in `out\`.*
