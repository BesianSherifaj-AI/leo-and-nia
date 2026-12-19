"""Read-only simultaneous sampling. Store timings and actions, never messages or images."""
from collections import Counter
from pathlib import Path
import json, statistics, time, argparse
parser=argparse.ArgumentParser()
parser.add_argument('--seconds',type=int,default=180)
parser.add_argument('paths',nargs='+',type=Path)
opts=parser.parse_args()
start=time.monotonic()
samples={path:[] for path in opts.paths}
def sample(path):
    s=json.loads(path.read_text(encoding='utf8'))
    record={'at':round(time.monotonic()-start,3),'clock':s['now'],'paused':s['paused']}
    for p in s['people'][1:]:
        b=p['brain']
        a=b.get('context',{}).get('selected') or b.get('action') or {}
        record[p['owner']]={'reply':b.get('receivedAt'),'ms':b.get('latency'),
            'travel':p['distance'],'choice':a.get('type'),'target':a.get('target'),
            'expired':b.get('expired'),'stale':b.get('stale'),'status':b['status'][:25],
            'busy':bool(p.get('study') or p.get('navigation') or p.get('motion')),
            'events':p.get('evolution',{}).get('count')}
    return record
while True:
    for path,rows in samples.items():
        try:
            if not rows or path.stat().st_mtime_ns!=rows[-1]['stamp']:
                rows.append(dict(stamp=path.stat().st_mtime_ns,**sample(path)))
        except (OSError,ValueError):pass
    if time.monotonic()-start>=opts.seconds:break
    time.sleep(.4)
for path,rows in samples.items():
    if len(rows)<2:print(path,'No progress');continue
    a,b=rows[0],rows[-1]
    print(path,round(b['at']-a['at'],1),'seconds at',round((b['clock']-a['clock'])/(b['at']-a['at']),3))
    for name in ('Leo','Nia'):
        unique={x[name]['reply']:x[name] for x in rows if x[name]['reply'] and x[name]['reply']>a['clock']}
        replies=list(unique.values())
        print(name,len(replies),'sampled decisions, median ms',statistics.median([x['ms'] for x in replies] or [0]),
            'travel',round(b[name]['travel']-a[name]['travel'],2),'m, expired',b[name]['expired']-a[name]['expired'],
            dict(Counter(x['choice'] for x in replies)))
print(json.dumps({str(k):v for k,v in samples.items()},separators=(',',':')))
