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
        assert a["available"] and a["x_analysed"] == 373 and a["y_overture"] >= a["y_analysed"] > 0
        assert a["sentence"] == f"We checked 373 of about {a['y_overture']:,} buildings along these streets (Overture estimate)."
        assert sum(r["n"] for r in a["reasons"]) == a["missed"]
        g = c.get("/areas/ward29/overture/missed").json()
        assert len(g["features"]) == a["missed"] and {f["properties"]["reason"] for f in g["features"]} <= set(overture.REASONS)
        assert c.get("/areas/ward29/hood").json()["overture"]["coverage"]["sentence"] == a["sentence"]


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
        r = c.post("/query", json={"area": "ward29", "text": "Businesses not in Overture"}).json()
        assert r["intent"] == "overture_businesses" and r["total"] == p["counts"]["only_ours"]
        f = c.post("/query", json={"area": "ward29", "filters": {"intent": "overture_businesses", "overture": "only_overture"}}).json()
        assert f["total"] == p["counts"]["only_overture"] and all(x["kind"] == "overture" for x in f["rows"])


def test_report_column_and_attribution(offline):
    from app import report
    assert "In Overture Places" in report.BUILDING_COLS and "Overture Maps Foundation" in report.FOOTER
    r = offline.get("/areas/ward29/report.xlsx")
    assert r.status_code == 200
    import io
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(r.content))
    about = [str(c.value) for row in wb["About"].iter_rows() for c in row if c.value is not None]
    assert any("We checked 373 of about" in x for x in about) and "© Overture Maps Foundation" in about
    head = [c.value for c in next(wb["Buildings with findings"].iter_rows(max_row=1))]
    assert "In Overture Places" in head
