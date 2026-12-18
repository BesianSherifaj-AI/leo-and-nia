"""Learned, local one-step action values. No plans, waypoint lists or text-to-motor lookup."""
from functools import lru_cache
import json
from pathlib import Path
import math
import os

ACTIONS = ('approach','pickup','offer','accept','decline','wait','stop','defer')
SLOTS = ('visit','item','recipient')
ROOT = Path(__file__).resolve().parent

def features(slots, senses, events, action):
    """Relational features. No world coordinates, future outcomes or test labels."""
    v,i,r = (slots.get(k) for k in SLOTS)
    hand=senses.get('right') or {}
    held=hand.get('holding') if hand.get('grip') else None
    offered=senses.get('sensedOffer') or {}
    kind=action['type']
    target=action.get('target')
    visits={e.get('target') for e in events if e['type']=='approach' and e.get('ok')}
    # A missed communication is scored independently from failed motor attempts.
    misses=sum(1 for e in events if e.get("code")!="unheard" and e['type']==kind and e.get('target')==target and e.get('ok') is False)
    return [int(x) for x in (
        *[kind==k for k in ACTIONS],
        *[slots.get('kind')==k for k in ('task','question','negative','cancel','other')],
        bool(v),bool(i),bool(r),v is not None and v in visits,
        bool(held),i is not None and held==i, bool(offered),
        bool(v) and v==target, bool(i) and i==target, bool(r) and r==target,
        bool(offered) and offered.get('from')==target,
        bool(i) and action.get('item')==i,
        target in senses.get('visible',{}), bool(senses.get('blocked')),
        min(misses,3), int(slots.get('confidence',1)>=.6))]

@lru_cache(maxsize=2)
def model(name):
    if name not in ('Leo','Nia'): raise ValueError('unknown learned policy')
    return json.loads((ROOT/('decisions-'+name+'.json')).read_text('utf8'))

def predict(trees,x):
    total=0
    for tree in trees:
        n=0
        while tree[n][0]>=0:
            f,t,l,r=tree[n]
            n=l if x[f]<=t else r
        total+=tree[n][1]
    return total/len(trees)

@lru_cache(maxsize=2)
def audibility(name):
    if name not in ('Leo','Nia'): raise ValueError('unknown learned policy')
    return json.loads((ROOT/('audibility-'+name+'.json')).read_text('utf8'))

def last_contact(events, peer):
    """Local evidence only. A successful new sighting at conversational distance
    supersedes an earlier failed communication. A refusal is never a missed sound."""
    if not peer:return False
    for e in reversed(events):
        if e.get('target')!=peer:continue
        if e.get('type')=='approach' and e.get('ok'):return False
        if e.get('type')=='offer':return e.get('code')=='unheard'
    return False

def rank(name, slots, senses, events, menu, vision=None):
    options = [a for a in menu if a['type'] in ACTIONS]
    options.append({'type':'defer'})
    values = []
    missed=last_contact(events,slots.get('recipient'))
    for a in options:
        x=features(slots,senses,events,a)
        score=predict(model(name),x)
        if missed:
            score+=predict(audibility(name),x)
        if vision and a==vision:
            score+=.12
        values.append((score,a))
    return sorted(values,key=lambda x:-x[0])

def adapt(text, slots, corrections):
    """A small per-lane kernel classifier. Only observed, successful repairs can vote.
    Require corroboration from independent episodes for a persistent reinterpretation."""
    from semantic import features as language
    def vec(q):
        return set(language(q,False))
    x=vec(text)
    out=dict(slots)
    for field in SLOTS:
        votes={}
        for ex in corrections[-32:]:
            if ex['before'].get(field)!=slots.get(field) or ex['after'].get(field)==slots.get(field):
                continue
            y=vec(ex['utterance'])
            similarity=len(x&y)/math.sqrt(max(1,len(x)*len(y)))
            label=ex['after'].get(field)
            votes[label]=votes.get(label,0)+similarity**4
        if votes:
            best=max(votes,key=votes.get)
            if votes[best]>1.05+sum(v for k,v in votes.items() if k!=best):
                out[field]=best
                out['adapted']=True
    return out

def perceive(state):
    """Bound the resident's own memory. Inactive goals remain available for corrections."""
    import semantic
    prior=state.get('objective') or {}
    mode=state['mode']
    speech=mode in ('private','room')
    if speech:
        earlier=state.get('superseded') or prior.get('request','')
        slots=semantic.interpret(state['message'],state['name'],earlier)
        if slots.get('kind')=='task' and not slots.get('correction'):
            slots=adapt(state['message'],slots,state.get('repairs',[]))
        if slots.get('correction') and not earlier:
            slots['confidence']=0
        return slots, []
    if state['senses'].get('sensedOffer'):
        return {'kind':'other','confidence':1}, []
    if not prior.get('closed') and prior.get('slots'):
        return prior['slots'],prior.get('events',[])
    return None,[]

def choose(state, proposal, sense, menu, slots, events):
    """The vision model keeps free speech and unconstrained activity.
    Trained residents also evaluate grounded choices for active requests."""
    if slots is None:
        return proposal
    info={'slots':slots,'policy':'vision'}
    proposal['decision']=info
    if os.getenv('SIM_DECISIONS','on')=='off':
        return proposal
    if not sense.get('sensedOffer') and slots.get('kind')=='other':
        return proposal
    vision=proposal.get('action')
    # Preserve explicit choices on an offer, including refusal. Never infer
    # consent from an invalid reply, silence or a free hand.
    if sense.get('sensedOffer'):
        info['policy']='vision'
        return proposal
    rating=rank(state['name'],slots,sense,events,menu,vision)
    info.update(policy='learned',scores=[[a['type'],a.get('target'),round(v,3)] for v,a in rating[:3]])
    best,action=rating[0]
    if action['type']=='defer':
        info['policy']='vision'
        return proposal
    if not vision or vision!=action:
        # Avoid attributing dialogue generated for a different physical action.
        if not vision or action['type']!='wait' or slots['kind']!='question':
            proposal['reply']=''
        proposal['action']=action
        proposal.pop('rejected',None)
    if slots.get('kind')=='task':
        proposal['goal']=(state['message'] if state['mode'] in ('room','private') else (state.get('objective') or {}).get('request',''))[:170]
    return proposal

