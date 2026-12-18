"""Score saved VLM proposals with the frozen second actor on new real layouts.
The prompts and first model proposals are unchanged. These are action decisions,
not fresh visual inferences. Collect layout senses during paired tests; store no chats or images.
"""
import sys,json,copy,os
from pathlib import Path
import decision_rooms as rooms
import intelligence as ai
from decision_compare import evaluate_action
from training.semantic_holdout import cases
import decision
from collections import Counter

def record(folder):
    think=ai.think
    def collect(state):
        out=think(state)
        if os.environ.get('SIM_DECISIONS')=='on' and state['mode'] in ('room','self'):
            s=state['senses']
            if not s.get('sensedOffer') and not s.get('pocket',{}).get('item'):
                r=s.get('right',{})
                if not r.get('grip') or r.get('holding')=='apple':
                    path=folder/(state['name']+('-held' if r.get('grip') else '-free')+'.json')
                    if not path.exists():
                        path.write_text(json.dumps(s),encoding='utf8')
        return out
    ai.think=collect

def replay(folder,source):
    os.environ['SIM_DECISIONS']='on'
    tests=list(cases())
    stats={p:Counter() for p in ai.RESIDENTS}
    rows=[json.loads(line) for line in source.read_text(encoding='utf8').splitlines()]
    assert sorted(r['index'] for r in rows)==list(range(200))
    for row in rows:
        test=tests[row['index']]
        name=test['name']
        assert (name,test['family'])==(row['name'],row['family'])
        h=stats[name]
        h['turns']+=1
        if row.get('error'):
            h['errors']+=1
            continue
        path=folder/(name+('-held' if test['family']=='pass-current' else '-free')+'.json')
        s=json.loads(path.read_text(encoding='utf8'))
        state=dict(name=name,senses=s,mode='room',speaker='Player',message=test['text'],superseded=test['previous'])
        slots,events=decision.perceive(state)
        menu=list(ai._menu(ai._actions(name,s,ai._sight(s)))[0].values())
        proposal=dict(action=row['vision'],reply='',goal='')
        new=decision.choose(state,proposal,s,menu,slots,events)['action']
        ok=evaluate_action(test['expected'],new)
        h['new']+=int(ok)
        h['first']+=int(row['on'])
        h['off']+=int(row['off'])
        h['changed']+=int(new!=row['learned'])
        if test['expected']['correction']:
            h['correction']+=int(ok)
            h['controlCorrection']+=int(row['off'])
        if not ok:print(name,test['family'],new)
    print(stats)

if __name__=='__main__':
    mode=sys.argv.pop(1)
    folder=Path(sys.argv.pop(1))
    if mode=='collect':
        folder.mkdir(exist_ok=True)
        record(folder)
        rooms.main()
    elif mode=='replay':replay(folder,Path(sys.argv[1]))
    else:raise ValueError('collect or replay')
