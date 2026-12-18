"""Untouched split authored after the released semantic.npz was frozen.

Each held-out construction uses all five item substitutions or five person-only
wordings. 20 x 5 x 2 examples, distinct from examples used for development.
"""
import os
for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"
os.environ["CUDA_VISIBLE_DEVICES"] = "-1"

import hashlib
import json
from pathlib import Path
import sys
from collections import Counter

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from training.semantic_eval import cases as dev_cases, evaluate, normalized

FROZEN="3755023f56193740b7edf0ea2a62def0e3e96103b2eccdb9a1d239a4e0f8b537"
# family, kind, first visitor, item, recipient, wording or alternate wordings.
# Correction inputs additionally carry a separately generated prior request.
FAMILIES = [
    ("short-distance", "task", "You", False, False, (
        "Come just a bit nearer to me", "Will you walk a little way towards me",
        "Please get a little closer over here", "Come and join me for a second",
        "Take a few steps over to my side")),
    ("peer-company", "task", "peer", False, False, (
        "Go keep {p} company by standing next to {pro}", "Stand right alongside {p}",
        "Get over there beside {p}", "Go and join {p} for a minute",
        "Walk over and meet up with {p}")),
    ("location-first","task",None,True,False,"Over there on the floor, pick up the {x} please"),
    ("hold-only","task",None,True,False,"Just grab that {x} and hold onto it for a moment"),
    ("request-as-favor","task",None,True,False,"Can I ask you to go and collect that {x} for me"),
    ("approach-before-lift","task","You",True,False,"Walk over and stand with me, then I need you to pick up the {x}"),
    ("defer-lift","task","peer",True,False,"Go up beside {p} first and only then grab the {x}"),
    ("peer-beneficiary","task",None,True,True,"Go and pick up the {x} for {p} if you can"),
    ("pass-along","task",None,True,True,"Would you grab that {x} and then make sure you hand it to {p}"),
    ("pass-current","task",None,False,True, (
        "Hand that over to {p} if you would", "Pass the thing you've got to {p}",
        "Will you give it straight to {p}", "Now take it over and give it to {pro}",
        "Offer {p} what you're holding there")),
    ("human-priority","task","You",True,True,"First come over and meet me here, after that grab the {x} and bring it to {p}"),
    ("correct-destination","task","You",True,True,(
        "I meant me before you do anything else", "Sorry, here first, by me",
        "No, please come this way to me first", "My mistake, I meant meet me first",
        "No I meant start by coming to me first")),
    ("correct-object","task","You",True,True,"Sorry, can you make that the {x} instead please"),
    ("correct-misheard","task",None,True,True,"No, I meant the {x}, you heard {old}"),
    ("refuse-transfer","negative",None,False,False,"Whatever you do, don't hand the {x} over to {p}"),
    ("refuse-pickup","negative",None,False,False,"Please don't try to take the {x} off the floor"),
    ("cancel-project","cancel",None,False,False,(
        "Cancel that for now please", "Stop the whole task right here",
        "Wait, forget the previous task", "Never mind, let's cancel that one",
        "Please stop all of that now")),
    ("question-completion","question",None,False,False,"Did you ever get around to giving {p} the {x}"),
    ("unrelated-fiction","other",None,False,False,"Tell me a funny story about {p} losing a {x}"),
    ("greet-return","other",None,False,False,(
        "Hi again, I'm back", "Hello to you both", "Hey, how nice to see you again",
        "Good morning to the two of you", "Welcome, glad you could join us")),
]


def cases():
    items=["apple","eraser","spray","pen","ball"]
    for j,(name,p,pro) in enumerate([("Leo","Nia","her"),("Nia","Leo","him")]):
        for i,(family,kind,first,take,give,phrases) in enumerate(FAMILIES):
            for k in range(5):
                x = items[(k+i+2*j)%5]
                old = items[(k+i+2*j+2)%5]
                template = phrases[k] if isinstance(phrases,tuple) else phrases
                prefix = ["",name+", ","Hey "+name+", ","Please "+name+", ",name+" "][(k+j)%5]
                text = prefix+template.format(x=x,p=p,pro=pro,old=old)
                corrected = family.startswith("correct-")
                previous = ""
                if corrected:
                    lead = {"correct-destination":"walk up to "+p+" first, ",
                            "correct-object":"come here first, ",
                            "correct-misheard":""}[family]
                    earlier=x if family=="correct-destination" else old
                    previous=f"{name}, {lead}get the {earlier} and hand it to {p}"
                elif (i+k)%3==0 or kind=="cancel":
                    previous=f"{name}, pick up the {old} and give it to {p}"
                yield dict(name=name,text=text,previous=previous,family=family,expected=dict(
                    kind=kind,visit=p if first=="peer" else first,item=x if take else None,
                    recipient=p if give else None,correction=corrected))


if __name__=="__main__":
    data=list(cases())
    if "--cases" in sys.argv:
        print(json.dumps(data,indent=2))
        raise SystemExit
    from training.semantic_train import examples
    train = {normalized(s) for s,_,_ in examples()}
    dev = {normalized(c["text"]) for c in dev_cases()}
    assert len(data)==200 and Counter(c["name"] for c in data)=={"Leo":100,"Nia":100}
    assert len(FAMILIES)==20 and len({(c["name"],c["text"]) for c in data})==200
    assert not (train|dev).intersection(normalized(c["text"]) for c in data)
    model=ROOT/"semantic.npz"
    print("Frozen weight match:", hashlib.sha256(model.read_bytes()).hexdigest()==FROZEN)
    print("200 test turns: 100 per listener, 30 corrections, 110 ordinary tasks, 60 non-task")
    print("20 new construction families. No train/development normalized utterance overlap.")
    full=evaluate(model,data,"--verbose" in sys.argv)
    base=evaluate(ROOT/"training"/"semantic_base.npz",data,"--verbose-base" in sys.argv)
    assert full["corrections"]>base["corrections"]
