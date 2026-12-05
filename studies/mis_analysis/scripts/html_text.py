import sys, re, html
t = open(sys.argv[1], encoding="utf-8", errors="replace").read()
m = re.search(r'<div class="entry-content[^"]*"[^>]*>(.*?)</div>\s*<!--|<article(.*?)</article>', t, re.S)
body = (m.group(1) or m.group(2)) if m else t
body = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', body, flags=re.S)
txt = html.unescape(re.sub(r'<[^>]+>', ' ', body))
txt = re.sub(r'\s+', ' ', txt)
dates = re.findall(r'"datePublished":"([^"]+)"', t)
print("datePublished:", dates[:2])
for kw in ["tax", "zone", "Zone", "sq"]:
    pass
sents = re.split(r'(?<=[.!?])\s+', txt)
for s in sents:
    if re.search(r'tax|zone|sq', s, re.I) and len(s) < 600: print("-", s)
