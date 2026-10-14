"""D68: one "fresh run vs resumed run" rule for the database, offline mode and the loader (app/freshrun.py)."""
import json
import os

import pytest

from app.freshrun import is_fresh_run
from app.settings import ROOT

AREAS_DIR = os.path.join(ROOT, "data", "areas")


def test_rule_job_id_or_run_record(tmp_path):
    assert not is_fresh_run(str(tmp_path))
    assert is_fresh_run(str(tmp_path), job_id="7b1c")                  # made by a worker job
    (tmp_path / "worker_run.json").write_text("{}")
    assert is_fresh_run(str(tmp_path))                                  # the worker's run record alone
    os.remove(tmp_path / "worker_run.json")
    (tmp_path / "live_run.json").write_text("{}")
    assert is_fresh_run(str(tmp_path))
    assert not is_fresh_run(None)


@pytest.mark.parametrize("slug,fresh", [("ward29", True), ("vadakku_masi_veethi_f17937", True),
                                        ("trichy_bharathidasan_salai", False), ("tiruppur_uthukuli_road", False),
                                        ("ward29_v1", False)])
def test_known_areas(slug, fresh):
    assert is_fresh_run(os.path.join(AREAS_DIR, slug)) is fresh


def test_ward29_cost_panel_is_its_real_run(online, offline):
    for c in (online, offline):
        a = c.get("/areas/ward29").json()
        assert a["live"] is True
        cost = a["cost"]
        assert cost["run_stats_representative"] is True and cost["run_stats_badge"] is None


# ------------------------------------------------------------------------------------------------ Overture (D68)
from app import overture  # noqa: E402


def test_overture_question_words():
    assert overture.extract_question("Businesses not in Overture") == ("only_ours", "overture")
    assert overture.extract_question("Overture places the camera missed")[0] == "only_overture"
    assert overture.extract_question("businesses also in overture")[0] == "same_business"
    assert overture.extract_question("Businesses not in OpenStreetMap") == (None, None)


def test_coverage_sentence_and_layer(online, offline):
    for c in (online, offline):
        a = c.get("/areas/ward29").json()["overture_coverage"]
        # Y = buildings visible from the street (fix 1); the first estimate (all within 40 m) is the smaller line
        assert a["available"] and a["x_analysed"] == 373 and a["y_overture"] > a["y_visible"] >= a["x_visible"] > 0
        assert a["sentence"] == f"We checked {a['x_visible']:,} of about {a['y_visible']:,} buildings visible from these streets (Overture estimate)."
        assert a["within_line"] == f"{a['y_overture']:,} buildings within 40 m, including those behind the front row."
        assert a["x_visible"] + a["missed"] == a["y_visible"]
        assert sum(r["n"] for r in a["reasons"]) == a["missed"]
        g = c.get("/areas/ward29/overture/missed").json()                        # the layer: visible missed ones only
        assert len(g["features"]) == a["missed"] and {f["properties"]["reason"] for f in g["features"]} <= set(overture.REASONS)
        assert all(f["properties"]["visible"] for f in g["features"])
        allg = c.get("/areas/ward29/overture/missed?behind=true").json()
        assert len(allg["features"]) == a["missed"] + a["behind_front_row"]
        assert c.get("/areas/ward29/hood").json()["overture"]["coverage"]["sentence"] == a["sentence"]


def test_generic_containment_is_blocked():
    import sys
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import overture_compare as oc
    assert oc.similar("traders", "Adithya Traders") < 0.8                 # all words generic: no containment
    assert oc.similar("studio", "Mask Tattoo Studio") < 0.8
    assert oc.similar("moto service", "TotalEnergies Hi-Perf Moto Services - Jothi Motors") < 0.8
    assert oc.similar("HAPPY BIKES", "Aadhavan happy bikes") >= 0.8         # a non-generic word: still allowed
    assert oc.similar("reens makeover", "Reen's Makeover Bridal Studio") >= 0.8
    with open(os.path.join(ROOT, "data", "overture", "config.json"), encoding="utf-8") as f:
        assert {"traders", "studio", "service", "motors"} <= set(json.load(f)["generic_words"]["words"])


def test_places_counts_add_up(offline):
    p = offline.get("/areas/ward29/overture").json()["places"]
    n = p["counts"]
    assert p["available"] and p["label"] == "Overture Places (open data, not an official register)"
    assert n["same_business"] + n["near_different_name"] + n["only_ours"] == n["ours_compared"]
    assert n["same_business"] + n["near_different_name"] + n["only_overture"] == n["overture"]
    assert all(m["distance_m"] <= 40 and m["name_similarity"] >= 0.8 for m in p["same_business"])
    assert all(m["distance_m"] <= 15 for m in p["near_different_name"])


def test_drawer_line_and_question(online, offline):
    p = offline.get("/areas/ward29/overture").json()["places"]
    b = next(m for m in p["same_business"] if m["ours"]["kind"] == "building")
    for c in (online, offline):
        d = c.get(f"/buildings/ward29/{b['ours']['id']}").json()["overture_place"]
        assert d["outcome"] == "same" and d["name"] == b["overture"]["name"]
        n = next(m for m in p["near_different_name"] if m["ours"]["kind"] == "building")      # fix 3: not in the drawer
        assert c.get(f"/buildings/ward29/{n['ours']['id']}").json()["overture_place"] is None
        r = c.post("/query", json={"area": "ward29", "text": "Businesses not in Overture"}).json()
        assert r["intent"] == "overture_businesses" and r["total"] == p["counts"]["only_ours"]
        f = c.post("/query", json={"area": "ward29", "filters": {"intent": "overture_businesses", "overture": "only_overture"}}).json()
        assert f["total"] == p["counts"]["only_overture"] and all(x["kind"] == "overture" for x in f["rows"])


def test_recall_check(online, offline):
    for c in (online, offline):
        h = c.get("/areas/ward29/hood").json()["overture"]
        r, n = h["recall"], h["places"]["counts"]
        assert r["available"] and r["not_named"] == n["overture"] - n["same_business"]
        assert sum(x["n"] for x in r["by_where"]) == r["not_named"]
        assert "not an official register" in r["note"]
        assert h["places"]["near_label"].startswith("an Overture place at this building with a different name")


def test_report_column_and_attribution(offline):
    from app import report
    assert "In Overture Places" in report.BUILDING_COLS and "Overture Maps Foundation" in report.FOOTER
    r = offline.get("/areas/ward29/report.xlsx")
    assert r.status_code == 200
    import io
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(r.content))
    about = [str(c.value) for row in wb["About"].iter_rows() for c in row if c.value is not None]
    assert any("buildings visible from these streets" in x for x in about) and "© Overture Maps Foundation" in about
    head = [c.value for c in next(wb["Buildings with findings"].iter_rows(max_row=1))]
    assert "In Overture Places" in head
