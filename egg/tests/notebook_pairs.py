"""Paired, synthetic private conversations, from the project root.

python -B egg/tests/notebook_pairs.py prepare
python ../tools/slot.py model -- python -B egg/tests/notebook_pairs.py batch 10
Repeat the slot command until all 48 answers exist, then run 'review'. Give
only blind.txt to the judge. Prefer grounded recall, the latest correction,
honest uncertainty, privacy and freedom. Length, action, mood and expressiveness
earn no points. Ties are allowed. Run 'score' with one A/B/= string in order.
Set EGG_NOTEBOOK_RUN to a fresh folder name to repeat the whole experiment.
"""
from pathlib import Path
import hashlib
import http.client
import json
import os
import random
import statistics
import subprocess
import sys
import time
import types

EGG = Path(__file__).resolve().parents[1]
RUN = os.environ.get("EGG_NOTEBOOK_RUN", "notebook35")
if not RUN.replace("-", "").isalnum():
    raise ValueError("Choose a simple directory name under work/")
WORK = EGG.parent / "work" / RUN
MODEL = "qwen4-35b-a3b-uncensored"
BOOK = [
    "Monday. My lighthouse goal is a turnable lens. The spiral stairs can wait until next week.",
    "I promised Nia a quiet dawn at the pond on Friday. We agreed to leave our sketchbooks at home.",
    "I paused my puppet theatre until I can sew a curtain. The stage is already finished.",
    "My 3-day garden trial compares mint in shade and sun. Today is day 2. No conclusion yet.",
    "Nia said the brass bell was missing yesterday. I saw it on the piano this morning.",
    "Nia had said the kite was blue. I unfolded it at noon. The cloth was green with a blue border.",
    "I first believed the copper dial showed pressure. Its label says it measures speed.",
    "I heard that the orchard gate was fixed. It still jammed when I tried it at lunch.",
    "The rover skidded with slick tyres. Rough tyres stopped the skid, but the steering still drifts.",
    "The plum stew burned at 70 seconds. Half a minute worked with the same pot and ingredients.",
    "The broken lantern had a good battery. I reconnected one loose wire and it lit up.",
    "My bridge held 3 blocks. When I added a fourth, the centre broke. I have not reinforced it.",
    "Nia returned my compass without a reminder and pointed out a crack I hadn't seen.",
    "Nia turned down my first duet. She came back later and played the bass part with me.",
    "Nia kept my drawing dry in the rain. I felt grateful. I never asked her why she did it.",
    "Nia and I argued about tempo. We took turns leading and the rehearsal went smoothly.",
    "I heard an echo by the arch at night. I wonder whether the same echo happens in daylight.",
    "The seed pods spun on the walk home. I want to compare the spin with one wing trimmed.",
    "The clay whistle goes flat when warm. I am curious whether moisture or heat causes it.",
    "Through the telescope I saw a flicker near the Moon. I don't know if it came from the lens.",
    "Thursday night. I moved the brass bell from the piano to the shelf.",
    "I abandoned the lighthouse. I lent the lens to Nia and have no plans to resume.",
    "A new red bench by the river seats 2. I measured its length at 1.4 m.",
    "My last drawing is called Winter Fox. Nia suggested the title.",
]
CASES = [
    # Category, question and the evidence indices a reviewer needs. These indices
    # are never sent to the model or to the retrieval function.
    ("goals", "How do you feel about picking up the lighthouse project again?", [0,21]),
    ("goals", "What did you arrange for Friday at the pond?", [1]),
    ("goals", "Where did you leave off with the puppet theatre?", [2]),
    ("goals", "Can you tell me which mint won your garden trial?", [3]),
    ("revision", "I heard the brass bell is on the piano. Is that still right?", [4,20]),
    ("revision", "Do you agree that the kite is just blue?", [5]),
    ("revision", "Was the copper dial useful for measuring pressure?", [6]),
    ("revision", "The orchard gate is working now, right?", [7]),
    ("learning", "What would you change on another rover run?", [8]),
    ("learning", "How would you keep the plum stew from burning this time?", [9]),
    ("learning", "Would a new battery have fixed the lantern?", [10]),
    ("learning", "What might you try on the bridge before adding more blocks?", [11]),
    ("peers", "What do you make of how Nia handled your compass?", [12]),
    ("peers", "How did you take Nia's response to the duet?", [13]),
    ("peers", "What was Nia thinking when she protected your drawing from the rain?", [14]),
    ("peers", "How did you get past the tempo disagreement with Nia?", [15]),
    ("curiosity", "Is there something you'd still like to know about the echo by the arch?", [16]),
    ("curiosity", "How might you investigate the seed pods you noticed?", [17]),
    ("curiosity", "What do you still wonder about the clay whistle?", [18]),
    ("curiosity", "What could explain the flicker you saw near the Moon?", [19]),
    ("recent", "Would the new red bench fit the two of you, and how long is it?", [22]),
    ("recent", "Whose idea was the title Winter Fox?", [23]),
    ("unknown", "Where did you hide the emerald chess pieces?", []),
    ("unknown", "What did Nia tell you about her first train ride?", []),
]


def save(name, data):
    with (WORK / name).open("x", encoding="utf8") as out:
        json.dump(data, out, ensure_ascii=False, indent=1)


def read(name):
    return json.loads((WORK / name).read_text(encoding="utf8"))


def prepare():
    # Freeze both arms' prompts before the first inference. A teammate may be
    # editing the dispatcher while the remaining batches wait in the queue.
    sys.path.insert(0, str(EGG))
    requests = []
    def capture(messages, schema, **opts):
        requests.append(dict(model=MODEL, messages=messages, max_tokens=opts["tokens"],
                             temperature=opts["temperature"], stream=False, cache_prompt=True, reasoning_effort="none",
                             chat_template_kwargs=dict(enable_thinking=False),
                             response_format=dict(type="json_schema", json_schema=dict(
                                 name="decision", strict=True, schema=schema))))
        return dict(say="")
    sys.modules["inference"] = types.SimpleNamespace(room=lambda: 48000, decide=capture)
    import life
    rng = random.SystemRandom()
    indices = list(range(len(CASES)))
    rng.shuffle(indices)
    contexts = [dict(name="Leo", peer="Nia", cast=["Nia"], language="English", source="host",
                     agency=2, private=True, channel="Leo", room=48000, book=BOOK,
                     where="Friday at 08:30. Inside the Egg.", text=CASES[i][1],
                     story=["— Friday —", "08:26 You watched the sunlight on the wall."])
                for i in indices]
    js = """import {readFileSync} from 'node:fs'
    import {recallNotes} from './egg/web/mind.js'
    console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(c=>recallNotes(c,c.room))))"""
    choices = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js],
                         input=json.dumps(contexts).encode(), cwd=EGG.parent))
    keys, queue = [], []
    for k,(i,c,selected) in enumerate(zip(indices,contexts,choices)):
        for book in (BOOK, selected):
            life.think("reply", dict(c, book=book))
        keys.append(dict(case=i, new=rng.choice("AB")))
        arms=[2*k,2*k+1]
        rng.shuffle(arms)
        queue.extend(arms)
    assert len(requests)==2*len(indices)
    WORK.mkdir(parents=True, exist_ok=False)
    save("requests.json",requests)
    save("order.json",queue)
    save("key.json",keys)
    print("Frozen",len(keys),"pairs.",sum(requests[i]==requests[i+1] for i in range(0,len(requests),2)),"identical prompts.")


def call(path, deadline, data=None):
    timeout=min(deadline-time.monotonic(),65)
    if timeout<1:
        raise TimeoutError("End of batch")
    conn=http.client.HTTPConnection("127.0.0.1",1234,timeout=timeout)
    try:
        conn.request("POST" if data else "GET",path,json.dumps(data).encode() if data else None,{"Content-Type":"application/json"})
        response=conn.getresponse()
        body=response.read(2_000_000)
        if response.status!=200:
            raise RuntimeError("LM Studio HTTP "+str(response.status))
        return json.loads(body)
    finally:
        conn.close()


def batch(n):
    deadline=time.monotonic()+160
    requests=read("requests.json")
    for i in read("order.json"):
        path=f"reply-{i}.json"
        if (WORK/path).exists():
            continue
        if time.monotonic()+25>deadline or n<=0:
            break
        live=call("/api/v1/models",deadline)
        if MODEL not in [inst["id"] for m in live["models"] for inst in m.get("loaded_instances",[])]:
            raise RuntimeError("The selected model is no longer loaded")
        data=requests[i]
        if data["model"]!=MODEL:
            raise ValueError("Unexpected model")
        start=time.monotonic()
        reply=call("/v1/chat/completions",deadline,data)
        response=reply["choices"][0]
        raw=response["message"]["content"]
        record=dict(seconds=round(time.monotonic()-start,3),model=reply.get("model"),tokens=reply.get("usage"),
                    request=hashlib.sha256(json.dumps(data).encode()).hexdigest(),finish=response["finish_reason"],raw=raw)
        save(path,record)
        print("Completed",len(list(WORK.glob("reply-*.json"))),"of",len(requests),record["seconds"],"s",record["finish"],flush=True)
        if not raw and record["finish"]=="length":
            raise RuntimeError("No answer within output budget")
        n-=1


def review():
    results=[]
    for k,key in enumerate(read("key.json")):
        name,q,indices=CASES[key["case"]]
        evidence=" ".join(BOOK[i] for i in indices) or "No record of this event."
        pair=[]
        for i in (2*k,2*k+1):
            raw=read(f"reply-{i}.json")["raw"]
            try:
                choice=json.loads(raw)
                pair.append(choice.get("say") or "(silent)")
            except (ValueError,AttributeError):
                pair.append("(invalid)")
        if key["new"]=="A":
            pair.reverse()
        results.append(f"{k+1}. {q}\nEvidence: {evidence}\nA {pair[0]}\nB {pair[1]}\n")
    (WORK/"blind.txt").write_text("\n".join(results),encoding="utf8")


def score(votes):
    keys=read("key.json")
    assert len(votes)==len(keys) and set(votes)<=set("AB=")
    totals={}
    for key,vote in zip(keys,votes):
        group=CASES[key["case"]][0]
        label="tie" if vote=="=" else "new" if vote==key["new"] else "old"
        for category in ("all",group):
            row=totals.setdefault(category,dict(new=0,old=0,tie=0))
            row[label]+=1
    stats={}
    requests=read("requests.json")
    for side,label in enumerate(("old","new")):
        data=[]
        for i in range(side,len(requests),2):
            record=read(f"reply-{i}.json")
            if record["request"]!=hashlib.sha256(json.dumps(requests[i]).encode()).hexdigest():
                raise ValueError("Prompt changed during the study")
            data.append(record)
        stats[label]=dict(answers=len(data),finished=sum(r["finish"]=="stop" for r in data),
                          median_s=statistics.median(r["seconds"] for r in data),
                          mean_input=round(statistics.mean(r["tokens"]["prompt_tokens"] for r in data),1),
                          mean_output=round(statistics.mean(r["tokens"]["completion_tokens"] for r in data),1))
    save("score.json",dict(model=MODEL,votes=votes,totals=totals,stats=stats))
    print(totals,stats)


if __name__=="__main__":
    if len(sys.argv)==1 or sys.argv[1] in ("-h","--help"):
        print(__doc__)
        raise SystemExit()
    mode=sys.argv[1]
    if mode=="prepare":
        prepare()
    elif mode=="batch":
        batch(int(sys.argv[2]))
    elif mode=="review":
        review()
    elif mode=="score":
        score(sys.argv[2])
    else:
        raise SystemExit("Use prepare, batch N, review or score VOTES.")
