import sys, pdfplumber
with pdfplumber.open(sys.argv[1]) as pdf:
    out = "\n\n".join(f"=== PAGE {i+1} ===\n" + (pg.extract_text() or "") for i, pg in enumerate(pdf.pages))
open(sys.argv[2], "w", encoding="utf-8").write(out)
