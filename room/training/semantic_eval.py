"""Development regression set. Its errors informed later training examples.

Run python -B training/semantic_eval.py [--verbose]. --cases dumps all 200 inputs
and expected outputs in JSON. This exercises intent recognition, not actions.
"""
import os
for key in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"):
    os.environ[key] = "1"
os.environ["CUDA_VISIBLE_DEVICES"] = "-1"

import json
from pathlib import Path
import sys
import time
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from semantic import _load, _interpret, TABLE

# Four independent phrasings per family. Speakers and object combinations are
# counterbalanced across the two listeners. The template set is evaluation-only.
FAMILIES = {
"visit-human": ("Would you come right up beside me", "Can you head over to my side", "Walk across to where I'm standing", "Come and stand by my side"),
"visit-peer": ("Could you move over beside {p}", "Walk across to where {p} is", "Go right up next to {p}", "Head over and join {p}"),
"pickup-floor": ("Get the {x} up off the ground", "Lean down and pick the {x} up", "Grab the {x} that's lying there", "Go lift that {x} off the floor"),
"pickup-hand": ("Use one hand to take the {x}", "Pick the {x} up in your right hand", "Reach out and grasp that {x}", "Hold that {x} in your hands"),
"visit-pickup": ("Come up beside me before grabbing the {x}", "Come right here and then take that {x}", "Walk over to my side and collect the {x}", "Visit me here then pick the {x} up"),
"peer-pickup": ("Approach {p} before picking up the {x}", "Go stand close by {p} then grab that {x}", "Move next to {p} and get hold of that {x}", "Go over by {p}, then lift the {x}"),
"pass-held": ("Pass what you have to {p}", "Hand it directly to {p}", "Go ahead and give it to {p}", "Give {p} what you have in your hand"),
"pass-named": ("Pass the {x} directly to {p}", "Hand the {x} across to {p}", "Bring that {x} right over to {p}", "Give {p} that {x} over there"),
"pickup-transfer": ("Go grab the {x} and hand it straight to {p}", "Pick that {x} up and pass it on to {p}", "Fetch the {x}, then let {p} have it", "Take the {x} and bring it over for {p}"),
"staged-transfer": ("Come to my side, grab that {x} and pass it along to {p}", "Come here before you pick up the {x} and give it straight to {p}", "Walk up next to me, get the {x}, then give {p} the thing", "Come over here for a moment then fetch the {x} and hand it to {p}"),
"third-person": ("Pick up that {x} and give it right to {pron}", "Go collect the {x} and then pass it along to {pron}", "Please grab that {x} and hand it directly to {pron}", "Could you bring the {x} over for {pron}"),
"courtesy": ("Would you do me a favor and grab the {x}", "When you have a minute could you get hold of the {x}", "If you're free can you pick that {x} up", "Do you mind lifting that {x} for me"),
"correct-human": ("Sorry, I meant come here to me first", "No, to my side first", "I meant come to me before all that", "Actually, me first please, then the rest"),
"correct-peer": ("Sorry, I meant {p} first of all", "I meant go see {p} before all that", "No, over to {p} first", "Actually, visit {p} first please"),
"correct-item": ("Sorry, I meant the {x} this time", "Correction, it should be the {x} instead", "No, make it that {x}", "I meant pick up the {x} instead please"),
"correct-contrast": ("No, I meant the {x} rather than that {old}", "I meant that {x}, not that {old}", "Sorry, not the {old}, use the {x} instead", "Actually get me the {x} instead of that {old}"),
"negative": ("Don't even try to pick the {x} up", "Please do not go grabbing that {x}", "Do not touch that {x} at all", "Don't get anywhere near the {x}"),
"negative-transfer": ("Please don't give that {x} away to {p}", "Never take that {x} over to {p}", "Don't pass the {x} along to {p}", "I don't want you giving {p} the {x}"),
"cancel": ("Please cancel the whole thing", "Stop what you're doing immediately", "Forget that last request", "Just stop whatever you're doing"),
"cancel-progress": ("Cancel that plan to pick up the {x}", "Stop trying to get hold of the {x}", "Abort the request to grab the {x}", "Forget my order to pick up the {x}"),
"question-sight": ("Where exactly is that {x} now", "Can you still see the {x} from here", "Is the {x} in your hand yet", "Who is holding the {x} right now"),
"question-past": ("Why did you hand that {x} over to {p}", "Did you manage to pick up the {x}", "Have you already given {p} the {x}", "Do you remember giving that {x} to {p}"),
"greeting": ("Hey, good to see you again", "Hello, my friend", "Thanks so much for helping", "Nice work today"),
"other-body": ("Take a slow look down at your fingers", "Try to draw a big circle with your pen", "Go ahead and kick the ball towards {p}", "Put the {x} back in your pocket"),
"other-speech": ("I saw {p} with the {x} earlier", "I think the {x} looks nice there", "Please repeat the words pick up the {x}", "Let's talk about the {x} for a moment"),
}


def cases():
    things = ["apple","ball","pen","spray","eraser"]
    for j, (name, partner, pron) in enumerate([("Leo","Nia","her"),("Nia","Leo","him")]):
        for i, (family, lines) in enumerate(FAMILIES.items()):
            for k, line in enumerate(lines):
                item = things[(i+k+2*j)%len(things)]
                old = things[(i+k+2*j+1)%len(things)]
                prefix = [name+", ","","Hey "+name+", ",name+" "][k]
                text = prefix + line.format(p=partner, x=item, old=old, pron=pron)
                prior = ""
                kind, visit, obj, recipient = "task", None, item, None
                correction = family.startswith("correct-")
                if family in ("visit-human","visit-peer","pass-held"):
                    obj = None
                if family in ("visit-human","visit-pickup","staged-transfer"):
                    visit = "You"
                if family in ("visit-peer","peer-pickup"):
                    visit = partner
                if family in ("pass-held","pass-named","pickup-transfer","staged-transfer","third-person"):
                    recipient = partner
                if correction:
                    visit = partner if family=="correct-peer" else "You"
                    recipient = partner
                    earlier = item if family in ("correct-human","correct-peer") else old
                    first = {"correct-human":"go to "+partner,"correct-peer":"come to me"}.get(family, "come here")
                    prior = f"{name}, {first}, get the {earlier} and give it to {partner}"
                if i>=16:
                    kind = family.split("-")[0]
                    if kind=="greeting":
                        kind="other"
                    obj = None
                if not correction and k==2:
                    prior = f"{name}, come here, pick up the {old} and give it to {partner}"
                yield dict(name=name, text=text, previous=prior, family=family, expected=dict(
                    kind=kind, visit=visit, item=obj, recipient=recipient, correction=correction))


def normalized(text):
    return " ".join(text.casefold().translate(TABLE).split()).replace("?", "").strip()


def evaluate(path, data, verbose):
    t = time.perf_counter()
    model = _load(path)
    cold_ms = (time.perf_counter()-t)*1000
    t = time.perf_counter()
    counts, wrong = Counter(), []
    for case in data:
        answer = _interpret(model,case["text"],case["name"],case["previous"])
        conf = answer.pop("confidence")
        expected = case["expected"]
        ok = answer == expected
        counts["exact"] += ok
        counts[case["name"]] += ok
        counts["kind"] += answer["kind"]==expected["kind"]
        counts["corrections"] += expected["correction"] and ok
        counts["ordinary"] += not expected["correction"] and ok
        counts["non_task_called_task"] += expected["kind"]!="task" and answer["kind"]=="task"
        counts["wrong_above_0.70"] += not ok and conf >= .70
        if not ok:
            wrong.append((case["family"], case["text"], answer, conf))
    us = (time.perf_counter()-t)*1e6/len(data)
    print(path.name, dict(counts), "load_ms", round(cold_ms,2),"us_per_msg",round(us,1))
    if verbose:
        for case in wrong:
            print(*case)
    return counts


if __name__ == "__main__":
    data = list(cases())
    if "--cases" in sys.argv:
        print(json.dumps(data, indent=2))
        raise SystemExit
    from training.semantic_train import examples
    train = {normalized(text) for text, _, _ in examples()}
    assert len(data)==200 and Counter(c["name"] for c in data)=={"Leo":100,"Nia":100}
    assert len(FAMILIES)==25 and len({(c["name"],c["text"]) for c in data})==200
    assert not train.intersection(normalized(c["text"]) for c in data)
    print("200 evaluation utterances, 25 development families, 100 per resident, no normalized training overlap")
    print("32 corrections; 168 others including 72 non-task turns")
    full = evaluate(ROOT/"semantic.npz",data,"--verbose" in sys.argv)
    baseline = evaluate(ROOT/"training"/"semantic_base.npz",data,"--verbose-base" in sys.argv)
    assert full["corrections"] > baseline["corrections"]
