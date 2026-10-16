"""geo-admin: every finding's ward and zone, and every area's zone, from exact positions (PostGIS; nothing guessed).

- building, pole / streetlight, business read from a sign: the ward whose polygon holds its point (`ST_Covers`; a point
  exactly on a shared border takes the lower ward number) — rule "point in ward";
- possible dark stretch: the ward holding the longest part of its line — rule "longest length in ward", with the share;
- a finding in no ward of its corporation: rule "outside every ward" (ward and zone empty, handled by hand);
- a corporation without ward boundaries (Madurai, Tiruppur): rule "no ward boundaries" (manual);
- its zone = its ward's zone (the Gazette list).
- an area's zone = the zone holding most of its analysed street length (`streets.geom` inside the zone outline) —
  rule "automatic from ward boundaries", with the share; no street length in any zone: unchanged, rule "outside every
  ward"; a corporation without zone outlines: unchanged (Head office sets it).
"""
RULE_AREA = "automatic from ward boundaries"

# D74: the ward border rule. A finding within BORDER_M metres of ANOTHER ward (a building / pole / streetlight point, or
# any part of a dark stretch's line), or whose position is approximate (a business read from a sign), keeps its placed
# ward for counting but is never routed automatically: a person confirms its ward. The one place this distance is set.
BORDER_M = 15.0
APPROXIMATE_TYPES = ("business",)          # findings whose position is approximate by construction


def area_corp(c, slug):
    """the area's corporation: its zone tag's corporation, else the corporation whose outline holds its streets' centre"""
    row = c.execute("select z.corporation_id from area_zones az join zones z on z.id = az.zone_id where az.area_slug = %s",
                    (slug,)).fetchone()
    if row:
        return row[0]
    row = c.execute("""select co.id from corporations co, areas a
                       join lateral (select ST_Centroid(ST_Collect(s.geom)) p from streets s where s.area_id = a.id) x on true
                       where a.slug = %s and co.outline is not null and ST_Covers(co.outline, x.p)
                       order by co.id limit 1""", (slug,)).fetchone()
    return row[0] if row else None


def place_area(c, slug, set_zone=True, by=None):
    """(re)place one area's findings and (set_zone) its zone. Returns a summary dict. The caller commits."""
    a = c.execute("select id from areas where slug = %s", (slug,)).fetchone()
    if not a:
        return {"slug": slug, "missing": True}
    area_id = a[0]
    corp = area_corp(c, slug)
    has = corp and c.execute("select exists (select 1 from wards where corporation_id = %s and geom is not null)",
                             (corp,)).fetchone()[0]
    c.execute("delete from placements where area_slug = %s", (slug,))
    if not has:
        for typ, table in (("building", "buildings"), ("asset", "assets"), ("business", "unmapped_businesses"),
                           ("dark_stretch", "streetlight_gaps")):
            c.execute(f"""insert into placements (area_slug, object_type, object_id, rule)
                          select %s, %s, id, 'no ward boundaries' from {table} where area_id = %s""", (slug, typ, area_id))
    else:
        for typ, table in (("building", "buildings"), ("asset", "assets"), ("business", "unmapped_businesses")):
            c.execute(f"""insert into placements (area_slug, object_type, object_id, ward_id, zone_id, rule)
                          select %s, %s, f.id, w.id, w.zone_id,
                                 case when w.id is null then 'outside every ward' else 'point in ward' end
                          from {table} f
                          left join lateral (select w.id, w.zone_id from wards w
                                             where w.corporation_id = %s and w.geom is not null and ST_Covers(w.geom, f.geom)
                                             order by w.number limit 1) w on true
                          where f.area_id = %s""", (slug, typ, corp, area_id))
        c.execute("""insert into placements (area_slug, object_type, object_id, ward_id, zone_id, rule, share)
                     select %s, 'dark_stretch', g.id, w.id, w.zone_id,
                            case when w.id is null then 'outside every ward' else 'longest length in ward' end,
                            case when w.id is null then null else w.len / nullif(ST_Length(g.geom::geography), 0) end
                     from streetlight_gaps g
                     left join lateral (select w.id, w.zone_id, ST_Length(ST_Intersection(w.geom, g.geom)::geography) len
                                        from wards w where w.corporation_id = %s and w.geom is not null
                                          and ST_Intersects(w.geom, g.geom)
                                        order by len desc, w.number limit 1) w on true
                     where g.area_id = %s""", (slug, corp, area_id))
    if has:
        mark_borders(c, slug, corp, area_id)
    counts = dict(c.execute("""select rule, count(*) from placements where area_slug = %s group by rule""", (slug,)).fetchall())
    by_type = {t: (n, k) for t, n, k in c.execute(
        """select object_type, count(*), count(ward_id) from placements where area_slug = %s group by object_type""", (slug,))}
    out = {"slug": slug, "corporation_id": corp, "has_wards": bool(has), "rules": counts, "by_type": by_type, "zone": None}
    before = c.execute("select zone_id, rule from area_zones where area_slug = %s", (slug,)).fetchone()
    out["zone_before"] = before[0] if before else None
    if set_zone and has:
        rows = c.execute("""select z.id, z.name, sum(ST_Length(ST_Intersection(z.outline, s.geom)::geography)) len,
                                   (select sum(ST_Length(geom::geography)) from streets where area_id = %s) total
                            from zones z join streets s on s.area_id = %s and ST_Intersects(z.outline, s.geom)
                            where z.corporation_id = %s and z.outline is not null
                            group by z.id, z.name order by len desc, z.ord""", (area_id, area_id, corp)).fetchall()
        if rows and rows[0][2] and rows[0][2] > 0:
            zid, zname, ln, total = rows[0]
            share = min(1.0, float(ln) / float(total)) if total else None
            c.execute("""insert into area_zones (area_slug, zone_id, updated_by, rule, share) values (%s, %s, %s, %s, %s)
                         on conflict (area_slug) do update set zone_id = excluded.zone_id, updated_at = now(),
                           updated_by = excluded.updated_by, rule = excluded.rule, share = excluded.share""",
                      (slug, zid, by, RULE_AREA, share))
            out.update(zone=zid, zone_name=zname, share=share, rule=RULE_AREA,
                       zones=[(r[1], round(float(r[2]))) for r in rows])
        else:
            c.execute("update area_zones set rule = 'outside every ward', share = 0 where area_slug = %s", (slug,))
            out.update(zone=out["zone_before"], rule="outside every ward")
    return out


def mark_borders(c, slug, corp=None, area_id=None):
    """D74: for every placed finding of the area, the nearest OTHER ward of its corporation within BORDER_M (geodesic
    metres; ward polygons are exact) and whether its position is approximate. Writes placements.border_ward_id /
    border_m / approximate only; the ward, zone and rule stay as placed. Returns {"border": n, "approximate": n}."""
    if area_id is None:
        a = c.execute("select id from areas where slug = %s", (slug,)).fetchone()
        if not a:
            return {"border": 0, "approximate": 0}
        area_id = a[0]
    corp = corp or area_corp(c, slug)
    c.execute("""update placements set border_ward_id = null, border_m = null, approximate = object_type = any(%s)
                 where area_slug = %s""", (list(APPROXIMATE_TYPES), slug))
    deg = BORDER_M / 90000.0                   # an index prefilter a little wider than BORDER_M (1 degree >= 90 km here)
    for typ, table in (("building", "buildings"), ("asset", "assets"), ("business", "unmapped_businesses"),
                       ("dark_stretch", "streetlight_gaps")):
        c.execute(f"""update placements p set border_ward_id = x.wid, border_m = x.d
                      from (select f.id oid, nb.id wid, nb.d
                            from placements q join {table} f on f.area_id = %s and f.id = q.object_id
                            join lateral (select w.id, ST_Distance(w.geom::geography, f.geom::geography) d from wards w
                                          where w.corporation_id = %s and w.geom is not null and w.id <> q.ward_id
                                            and ST_DWithin(w.geom, f.geom, %s)
                                            and ST_DWithin(w.geom::geography, f.geom::geography, %s)
                                          order by d, w.number limit 1) nb on true
                            where q.area_slug = %s and q.object_type = %s and q.ward_id is not null) x
                      where p.area_slug = %s and p.object_type = %s and p.object_id = x.oid""",
                  (area_id, corp, deg, BORDER_M, slug, typ, slug, typ))
    n = c.execute("""select count(*) filter (where border_ward_id is not null), count(*) filter (where approximate)
                     from placements where area_slug = %s""", (slug,)).fetchone()
    return {"border": n[0], "approximate": n[1]}


def summary_line(r):
    bt = r.get("by_type", {})
    parts = [f"{t} {k}/{n}" for t, (n, k) in sorted(bt.items())]
    z = f" · zone {r.get('zone_name') or r.get('zone')} ({r['share'] * 100:.0f}% of its street length)" if r.get("share") is not None \
        else f" · zone unchanged ({r.get('rule') or 'no ward boundaries'})"
    return f"{r['slug']}: with a ward {', '.join(parts)}{z}"
