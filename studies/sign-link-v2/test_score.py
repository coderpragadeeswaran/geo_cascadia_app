"""Tests for score.py's scoring rules (PROTOCOL.md "Scoring" and "Objective"). No area data needed.

    python -m pytest test_score.py -q
"""
from collections import Counter

import pytest

import score as S


def row(label, outline="", stratum="attached", cameras="one", crop="c1"):
    return {"label": label, "label_outline": outline, "stratum": stratum, "cameras": cameras, "crop": crop}


def test_judge():
    assert S.judge("w1", row("2", "w1")) == "right"
    assert S.judge("w2", row("2", "w1")) == "wrong"
    assert S.judge(None, row("2", "w1")) == "wrong"
    assert S.judge(None, row("other")) == "right"          # no outline and label other: right
    assert S.judge("w1", row("other")) == "wrong"
    assert S.judge("w1", row("cant_tell")) == "cant"


class FakeRun:
    """S0 links c1->w1, c2->w2, c3->w9; S4 flags c3; S1 moves c2 to w3"""
    crops = ["c1", "c2", "c3"]
    s0 = {"c1": "w1", "c2": "w2", "c3": "w9"}

    def link(self, method, k, p):
        if method == "S4" and k == "c3":
            return self.s0[k], True
        if method == "S1" and k == "c2":
            return "w3", False
        return self.s0[k], False

    def changed(self, method, p):
        return sum(self.link(method, k, p)[0] != self.s0[k] for k in self.crops)


def test_score_counts_and_groups():
    rows = [row("1", "w1", "attached", "one", "c1"), row("1", "w3", "detached", "several", "c2"),
            row("1", "w9", "corner", "one", "c3"), row("cant_tell", crop="c1")]
    r = FakeRun()
    s0 = S.score(r, "S0", {}, rows)
    assert s0["all"] == {"n": 4, "right": 2, "wrong": 1, "cant": 1}
    assert s0["detached"] == {"n": 1, "wrong": 1} and s0["several cameras"] == {"n": 1, "wrong": 1}
    s1 = S.score(r, "S1", {}, rows)
    assert s1["all"]["right"] == 3 and "wrong" not in s1["all"]
    s4 = S.score(r, "S4", {}, rows)                         # a flagged item: neither right nor wrong, its kept S0 judged
    assert s4["all"]["flagged"] == 1 and s4["all"]["flagged_s0_right"] == 1 and s4["all"]["right"] == 1
    assert sum(s4["all"].get(k, 0) for k in ("right", "wrong", "cant", "flagged")) == s4["all"]["n"]


def test_objective_and_tie_break_order():
    assert S.objective({"right": 10, "wrong": 2}) == 4
    # same objective: fewer changes first, then the stricter value (higher share, smaller distance)
    c = [(-4, 7, -S.STRICT["t_own"] * 0.5, 0.5), (-4, 3, -S.STRICT["t_own"] * 0.6, 0.6), (-4, 3, -S.STRICT["t_own"] * 0.8, 0.8)]
    assert sorted(c, key=lambda x: x[:3])[0][3] == 0.8
    d = [(-4, 3, -S.STRICT["d_max"] * 2, 2), (-4, 3, -S.STRICT["d_max"] * 8, 8)]
    assert sorted(d, key=lambda x: x[:3])[0][3] == 2


def test_labels_are_owner_confirmed():
    rows = S.label_rows()
    assert len(rows) == 110 and Counter(r["set"] for r in rows) == {"dev": 41, "test": 39, "trichy": 30}
    sav = next(r for r in rows if r["in_sample_because"] == "savitha")
    assert sav["set"] == "test" and sav["label_outline"] == "w1252504945"


def test_s4_rule():
    import methods as M
    assert M.s4([("a", True), ("a", True), (None, False)], "s0", 2) == ("a", False)
    assert M.s4([("a", True), ("b", True), (None, False)], "s0", 1) == ("s0", True)       # disagree -> S0, flagged
    assert M.s4([("a", True), (None, False), (None, False)], "s0", 2) == ("s0", True)     # too few apply
    assert M.s4([("a", True), (None, False), (None, False)], "s0", 1) == ("a", False)
