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
        assert a["sentence"] == f"373 checked · about {a['y_visible']:,} visible from these streets (Overture estimate)."   # D69
        o = a["ours_vs_visible"]                                      # D69: every checked building accounted for
        assert o["visible"] + o["behind"] + o["no_overture"] == 373 and str(o["behind"]) in a["how"]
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


def test_places_matching_kept_in_the_file_only(offline):
    """D69: the matching stays in overture.json (rules unchanged, counts add up) but the API no longer serves it"""
    with open(os.path.join(AREAS_DIR, "ward29", "overture.json"), encoding="utf-8") as f:
        p = json.load(f)["places"]
    n = p["counts"]
    assert n["same_business"] + n["near_different_name"] + n["only_ours"] == n["ours_compared"]
    assert n["same_business"] + n["near_different_name"] + n["only_overture"] == n["overture"]
    assert all(m["distance_m"] <= 40 and m["name_similarity"] >= 0.8 for m in p["same_business"])
    o = offline.get("/areas/ward29/overture").json()
    assert "places" not in o and "recall" not in o


def test_no_drawer_line_and_no_question(online, offline):
    """D69: no "Also in Overture Places" in the drawer; "Businesses not / also in Overture" is not an Overture answer"""
    with open(os.path.join(AREAS_DIR, "ward29", "overture.json"), encoding="utf-8") as f:
        b = next(m for m in json.load(f)["places"]["same_business"] if m["ours"]["kind"] == "building")
    for c in (online, offline):
        assert "overture_place" not in c.get(f"/buildings/ward29/{b['ours']['id']}").json()
        for q in ("Businesses not in Overture", "Businesses also in Overture"):
            r = c.post("/query", json={"area": "ward29", "text": q}).json()
            assert r.get("intent") != "overture_businesses"
        f = c.post("/query", json={"area": "ward29", "filters": {"intent": "overture_businesses", "overture": "only_ours"}})
        assert f.status_code == 422


def test_signs_read_line(online, offline):
    """D69: the one line kept on Under the Hood > Signs read"""
    with open(os.path.join(AREAS_DIR, "ward29", "overture.json"), encoding="utf-8") as f:
        n = json.load(f)["places"]["recall"]["by_where"]["in_analysed"]
    for c in (online, offline):
        h = c.get("/areas/ward29/hood").json()["overture"]
        assert "places" not in h and "recall" not in h
        assert h["signs_unread"]["line"] == f"{n} businesses listed in Overture sit inside buildings we analysed, but we did not read their sign."


def test_report_column_and_attribution(offline):
    from app import report
    assert "In Overture Places" not in report.BUILDING_COLS and "Overture Maps Foundation" in report.FOOTER   # D69
    r = offline.get("/areas/ward29/report.xlsx")
    assert r.status_code == 200
    import io
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(r.content))
    about = [str(c.value) for row in wb["About"].iter_rows() for c in row if c.value is not None]
    assert any("visible from these streets" in x for x in about) and "© Overture Maps Foundation" in about
    head = [c.value for c in next(wb["Buildings with findings"].iter_rows(max_row=1))]
    assert "In Overture Places" not in head
    assert not any("Overture shops, offices" in x for x in about)
