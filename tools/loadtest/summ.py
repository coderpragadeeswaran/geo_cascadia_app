import json, sys
for run in sys.argv[1:]:
    print("==", run)
    for l in open(f'steps_{run}.jsonl'):
        s=json.loads(l)
        if s.get('end'): print(' END', s); continue
        print({k:(round(v) if isinstance(v,float) else v) for k,v in s.items() if k not in ('slowest','fail_reasons','run')}); print('   slow', [(x['name'],round(x['p95_ms']),x['n']) for x in s['slowest'][:3]]); print('   fails', s['fail_reasons'])
    try:
        m=json.load(open(f'monitor_{run}.json'))
        print(' select1 ms', [r.get('select1_ms') for r in m][::4]); print(' conns', [r.get('conns_total') for r in m][::4]); print(' logerr', [ (r.get('log_errors') or [''])[0][:110] for r in m if r.get('log_errors')][:2])
    except Exception as e: print(e)
