r"""D90: write docs/copilot_tamil_strings.md — every English / Tamil pair of the assistant, for review by a Tamil reader.

    backend\.venv\Scripts\python tools\copilot_tamil_strings.py

Sources (read, never changed): web/src/lib/copilotStrings.ts (the panel and the cards), web/src/components/copilot/guides.ts
(the walkthroughs), backend/app/copilot_tools.py and copilot.py (the answers' fixed sentences: T(lang, "en", "ta")), and
the field visit's step help (STEP_HELP). A string with {n}-style slots keeps them in both languages.
"""
import ast
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "copilot_tamil_strings.md")


def ts_dict(path):
    txt = open(path, encoding="utf-8").read()
    for m in re.finditer(r"'([\w.]+)':\s*\{\s*en:\s*'((?:[^'\\]|\\.)*)',\s*ta:\s*'((?:[^'\\]|\\.)*)'\s*\}", txt):
        yield m.group(1), m.group(2), m.group(3)


def ts_guides(path):
    txt = open(path, encoding="utf-8").read()
    topic = None
    for line in txt.splitlines():
        t = re.match(r"\s{2}(\w+): \[$", line)
        if t:
            topic = t.group(1)
        en = re.search(r"en: \['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\]", line)
        ta = re.search(r"ta: \['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\]", line)
        if en and ta:
            yield f"guide {topic}: title", en.group(1), ta.group(1)
            yield f"guide {topic}: text", en.group(2), ta.group(2)


def py_T(path):
    """every T(lang, <en>, <ta>) call with two string (or f-string) arguments"""
    tree = ast.parse(open(path, encoding="utf-8").read())
    src = open(path, encoding="utf-8").read()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "T" and len(node.args) == 3:
            en, ta = node.args[1], node.args[2]
            if isinstance(en, (ast.Constant, ast.JoinedStr)) and isinstance(ta, (ast.Constant, ast.JoinedStr)):
                g = lambda n: n.value if isinstance(n, ast.Constant) else ast.get_source_segment(src, n)   # noqa: E731
                yield f"{os.path.basename(path)}:{node.lineno}", g(en), g(ta)


def steps(path):
    txt = open(path, encoding="utf-8").read()
    for m in re.finditer(r'(\d): \("([^"]+)", "([^"]+)",\s*"([^"]+)", "([^"]+)"\)', txt):
        yield f"visit step {m.group(1)}: title", m.group(2), m.group(4)
        yield f"visit step {m.group(1)}: text", m.group(3), m.group(5)


def esc(s):
    return str(s).replace("|", "\\|").replace("\\'", "'")


def main():
    rows = []
    rows += [("panel / cards", k, e, t) for k, e, t in ts_dict(os.path.join(ROOT, "web", "src", "lib", "copilotStrings.ts"))]
    rows += [("walkthroughs", k, e, t) for k, e, t in ts_guides(os.path.join(ROOT, "web", "src", "components", "copilot", "guides.ts"))]
    rows += [("field visit help", k, e, t) for k, e, t in steps(os.path.join(ROOT, "backend", "app", "copilot_tools.py"))]
    for f in ("copilot_tools.py", "copilot.py"):
        rows += [("answers (server)", k, e, t) for k, e, t in py_T(os.path.join(ROOT, "backend", "app", f))]
    lines = ["# Ask GEO-CASCADIA — Tamil strings for review (D90)", "",
             "Every English / Tamil pair of the assistant, generated from the code by `tools/copilot_tamil_strings.py` "
             "(run it again after a change). The assistant answers in the language of the question; a card's buttons "
             "follow that answer. Street names, sign text, people and zone names stay as the data has them. Slots such as "
             "`{n}` or `{w['number']}` are filled in at run time. Please mark a wrong or stiff Tamil line in the last column.",
             "", f"{len(rows)} strings.", "",
             "| # | Where | Key / place | English | Tamil | Review |", "|---|---|---|---|---|---|"]
    for i, (where, k, e, t) in enumerate(rows, 1):
        lines.append(f"| {i} | {where} | `{esc(k)}` | {esc(e)} | {esc(t)} | |")
    lines += ["", "Tamil keywords the built-in answers understand (copilot_rules.py): பதிவேட்டில் இல்லை / பதிவில் இல்லை (not in "
              "register), கடை (shop), வீடு (house), தாமத (overdue), மண்டல (zone), இன்று / சுருக்கம் (today), அடுத்த (next), "
              "எப்படி (how), உரிமையாளர் (owner), அறிவிப்பு (notification), நினைவூட்ட (remind), வேறுபடு (differ), "
              "இருண்ட (dark), விளக்கு (light), கம்பம் (pole), வார்டு (ward), படி (step), அவற்றை / இவற்றை (them).", ""]
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print(f"wrote {OUT}: {len(rows)} strings")


if __name__ == "__main__":
    main()
