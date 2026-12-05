import json,sys
rows={r['n']:r for r in json.load(open('sample.json'))}
cache={}
for n in map(int,sys.argv[1:]):
    r=rows[n]
    if r['slug'] not in cache: cache[r['slug']]=json.load(open(rf"C:\projects\geo-cascadia-app\data\areas\{r['slug']}\detections.json"))
    d=cache[r['slug']]
    print(n, {k:(round(d[i]['x1']),round(d[i]['y1']),round(d[i]['x2']),round(d[i]['y2']), d[i]['conf']) for k,i in r['labels'].items() if k[0].isdigit()})
