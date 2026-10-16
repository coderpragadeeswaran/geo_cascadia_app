"""labels_draft.txt (AI first pass) -> labels.csv with the candidate outline ids, for the owner to correct by eye."""
import csv, json
it = {r["n"]: r for r in json.load(open("items.json", encoding="utf-8"))["items"]}
rows = []
for line in open("labels_draft.txt", encoding="utf-8"):
    n, lab, conf, notshop, note = line.rstrip("\n").split("|", 4)
    n = int(n); r = it[n]
    fp = r["candidates"][int(lab) - 1] if lab.isdigit() else ""
    rows.append({"n": n, "image": r["image"], "area": r["slug"], "split": r["split"], "crop": r["crop"], "sign_text": r["text"] or "",
                 "label": lab, "label_outline": fp, "not_shop_sign": notshop, "confidence": conf,
                 "candidates": " ".join(f"{i}={c}" for i, c in enumerate(r["candidates"], 1)),
                 "stratum": r["primary"], "cameras": r["cameras"], "in_sample_because": r["why"],
                 "who": "AI first pass (Claude Code)", "owner_label": "", "owner_note": "", "note": note})
assert sorted(x["n"] for x in rows) == sorted(it), "every item labelled once"
with open("labels.csv", "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(sorted(rows, key=lambda x: x["n"]))
from collections import Counter
for s in ("dev", "test", "trichy"):
    c = Counter("cant_tell" if x["label"] == "cant_tell" else "other" if x["label"] == "other" else "outline" for x in rows if x["split"] == s)
    print(s, dict(c), "not shop sign:", sum(x["not_shop_sign"] == "yes" for x in rows if x["split"] == s))
