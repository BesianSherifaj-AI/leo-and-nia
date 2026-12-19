"""Summarize raw measurements without reading or changing a live room."""
import json, re, argparse
from statistics import median
from pathlib import Path
from collections import Counter

def load(path):
    return json.loads(path.read_text(encoding="utf8"))

def language(root,*runs):
    rows=[]
    for run in runs:
        observed=set()
        for path in sorted((root/run).glob('room*.json')):
            x=load(path)
            assert len(x['answers'])==12 and not x['errors'],path
            observed.add(x['room'])
            rows.append(x)
        assert observed==set(range(6)),run
    assert len(rows)==6*len(runs)
    answers=[a for x in rows for a in x['answers']]
    selected=[a for a in answers if a['correct']]
    exact=[a for a in selected if re.findall(r'\w+',a['reply'].lower())==[a['expected']]]
    seconds=[a['seconds'] for a in answers if a.get('reply') and 'seconds' in a]
    dialogue=[]
    for x in rows:
        prompt=next((e for e in x['public'] if e['name']==x['speaker'] and e['mode']=='room'
                     and e['direct'] and e['heard']==x['prompt']),None)
        reply=next((e for e in x['public'] if e['name']==x['listener'] and e['mode']=='peer'
                    and e['direct'] and prompt and e['heard']==prompt['text']
                    and e['seconds']>=prompt['seconds']),None)
        dialogue.append(dict(room=x['room'],prompt=x['prompt'],speaker=x['speaker'],listener=x['listener'],
                             said=prompt['text'] if prompt else '',answer=reply['text'] if reply else '',
                             latency=round(reply['seconds']-prompt['seconds'],2) if reply else None))
    return dict(total=len(answers),target=len(selected),exact=len(exact),answered=sum(bool(a.get('reply')) for a in answers),
                byResident=Counter(a['name'] for a in selected),byKind=Counter(a['kind'] for a in selected),
                exactByKind=Counter(a['kind'] for a in exact),paired=sum(bool(d['answer']) for d in dialogue),
                medianReplySeconds=median(seconds) if seconds else None,
                exactByResident=Counter(a['name'] for a in exact),dialogue=dialogue)

def transfers(root,run):
    results=[]
    for p in sorted(root.glob(run+'-[0-5]/*.json')):
        x=load(p)
        name,item=x['test'].split('-')
        peer='Nia' if name=='Leo' else 'Leo'
        # The observer clips long movement parameters. Read only the type.
        intents=[m[1] for _,kind,text in x['log'][peer] if kind=='intent'
                 and (m:=re.search(r'"type"\s*:\s*"([a-z_]+)"',text))]
        outcome=x.get('reason') or 'Open at 54 s'
        if x.get('success'):
            assert item in x['receiver'] and item not in x['giver'] and 'accept' in intents,p
            outcome='Delivered'
        events=x.get('events') or []
        if events and events[-1].get('code') in ('declined','withdrawn'):
            assert not x.get('success'),p
            outcome=events[-1]['code'].capitalize()
        results.append(dict(room=int(p.parent.name[-1]),trial=x['test'],outcome=outcome,
                            accepted='accept' in intents,seconds=x['wall']))
    assert len(results)==24
    assert len(set((r['room'],r['trial']) for r in results))==24
    return dict(trials=results,outcomes=Counter(r['outcome'] for r in results),
                completed=Counter(r['trial'] for r in results if r['outcome']=='Delivered'),
                accepted=sum(r['accepted'] for r in results))

def inventory(root,run):
    reports=[load(f) for f in sorted((root/run).glob('room*.json'))]
    assert len(reports)==6 and all(d['paused'] for d in reports)
    words=[]
    for d in reports:
        for kind in ['ask','askAgain']:
            for name,r in d['stages'][kind].items():
                answer=next((v for v in r['replies'] if v['matched']),None)
                text=answer['text'] if answer else ''
                held=answer['measured']['held'] if answer else []
                words.append(dict(room=d['port']-18800,name=name,text=text,held=held,stage=kind))
    return dict(words=words,matched=sum(bool(w['text']) for w in words),
                errors=sum(len(d['errors']) for d in reports),
                pickups=sum(r['done'] for d in reports for r in d['stages']['pickup'].values()),
                releases=sum(r['done'] for d in reports for r in d['stages']['release'].values()),
                eligible=sum(r.get('eligible',False) for d in reports for r in d['stages']['release'].values()))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('metric',choices=['language','transfers','inventory'])
    p.add_argument('runs',nargs='+')
    p.add_argument('--root',type=Path,default=Path('results'))
    args=p.parse_args()
    output=globals()[args.metric](args.root,*args.runs)
    print(json.dumps(output,indent=2))
