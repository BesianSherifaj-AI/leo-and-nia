"""Print all 23 decision kinds plus three summaries from a synthetic room."""
from pathlib import Path
import json
import subprocess
import sys
from unittest.mock import patch

LAB = Path(__file__).resolve().parent
ROOT = LAB.parents[2]
sys.path.insert(0, str(ROOT/"egg"))
import act
import life
import inference
import resident


def contexts():
    source = subprocess.check_output(["node", str(LAB/"mind_prompts.mjs")], cwd=ROOT, encoding="utf8")
    base = json.loads(source)
    for kind in (*resident.KINDS, *act.INTERNAL):
        c = dict(base, peer="Nia", **{"from":"Nia"}, subject="A garden shelter", doing="planning a garden shelter",
                 text="How can we keep the seedlings dry?", topic="rain", spot="Water hit the roof.",
                 viewer="Visitor", question="Where are the seedlings?", options=["draw","nothing","own steps"],
                 chips=[], pantry=["apple","sugar"], stock="one apple", grid="X O 3 4 5 6 7 8 9", free=[3,4,5,6,7,8,9],
                 where_up=["Moon above the ridge"], up=["Moon"], land=["pond"], w=24,d=24,view="...\n...",
                 movement={"grounded":True}, distance=3, side="red", goal="blue" if kind=="play" else "Care for the garden",
                 lines=["Nia: What about a roof?"], book=["Last week the pots stood outside."],
                 until="Noon", prior=[], plan="", feedback="One post stands.", done=["One post stands."])
        if kind=="line":
            c.update(members=["Leo","Nia","Mia"],invitees=["Cal"],conversation=["Nia: What about a roof?"],turn=1)
        if kind in ("act","hear"):
            c.update(task="Check the roof",source="host",must=True,free=False)
        if kind=="code":
            c.update(workshop={"kind":"solid","rev":0,"summary":"Empty editor."})
        if kind not in ("asked","act","memo"):
            c.pop("from",None)
        if kind!="answer":
            c.pop("viewer",None)
        if kind not in ("hear","asked"):
            c.pop("doing",None)
        if kind not in {"note","act","code",*resident._MAIN}:
            for key in ("subject","feedback","done"):
                c.pop(key,None)
        if kind=="stroke":
            c.update(studio="Blank board.")
        yield kind,c


def prompts():
    result = {}
    for kind,c in contexts():
        def capture(messages,schema,**options):
            result[kind]="\n".join(m["content"] for m in messages)
            raise StopIteration
        with patch.object(inference,"decide",side_effect=capture),patch.object(inference,"room",return_value=16384):
            try:
                life.think(kind,c)
            except StopIteration:
                pass
    return result


if __name__=="__main__":
    folder=ROOT/"work"/("review-before" if "--before" in sys.argv else "review-after")
    folder.mkdir(parents=True,exist_ok=True)
    readings=prompts()
    for kind,body in readings.items():
        (folder/(kind+".txt")).write_text(body,"utf8")
    sizes={k:len(s) for k,s in readings.items()}
    (folder/"lengths.json").write_text(json.dumps(sizes,indent=2),"utf8")
    print(len(sizes), "prompts,", sum(sizes.values()), "characters")
