import sys, pdfplumber
p = sys.argv[1]
with pdfplumber.open(p) as pdf:
    print("pages", len(pdf.pages))
    for i, pg in enumerate(pdf.pages):
        t = pg.extract_text() or ""
        print(f"--- page {i+1} chars={len(t)} images={len(pg.images)} size={pg.width:.0f}x{pg.height:.0f}")
        print(t[:300].encode("ascii","replace").decode())
