import duckdb, json, sys
con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
q = """
SELECT id, names.primary AS name, NULL AS cat, addresses, sources[1].dataset AS src,
       ST_X(geometry) AS lon, ST_Y(geometry) AS lat
FROM read_parquet('s3://overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/*', hive_partitioning=1)
WHERE bbox.xmin BETWEEN 76.9670 AND 76.9895 AND bbox.ymin BETWEEN 11.0245 AND 11.0405
"""
con.execute("INSTALL spatial; LOAD spatial;")
rows = con.execute(q).fetchall()
out = [dict(id=r[0], name=r[1], cat=r[2], addresses=r[3], src=r[4], lon=r[5], lat=r[6]) for r in rows]
json.dump(out, open("cache/overture_places_2026-11-18.json", "w", encoding="utf-8"), ensure_ascii=False, default=str)
print(len(out), "places;", sum(1 for o in out if o["addresses"]), "with addresses")
