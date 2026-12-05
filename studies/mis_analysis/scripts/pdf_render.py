import sys, pypdfium2 as pdfium
pdf = pdfium.PdfDocument(sys.argv[1])
for n in sys.argv[3:]:
    pdf[int(n)-1].render(scale=1.4).to_pil().save(f"{sys.argv[2]}/page{n}.png")
