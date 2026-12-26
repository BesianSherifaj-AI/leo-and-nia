"""Build the local, self-contained trial ledger from recorded fictional worlds."""
from collections import Counter, defaultdict
from html import escape
import json
from pathlib import Path
import re
import subprocess
import shutil
from statistics import median
from mind_sections import sections
import sys
import wave

ROOT=Path(__file__).resolve().parents[3]/"work"
LIVE=ROOT/"live"
KINDS="talk music drawing computer blocks building workshop".split()


def rows(path):
    return [json.loads(line) for line in path.read_text("utf8").splitlines()] if path.exists() else []


def song(score,wav):
    bars=score["bars"]
    instruments=set()
    parts=defaultdict(list)
    lengths=set()
    for start,pitch,duration,vol,inst,voice,*opts in score["notes"]:
        if opts and opts[0].get("count") or not vol:
            continue
        instruments.add(inst)
        if inst in ("clap","drums"):
            continue
        lengths.add(round(duration,2))
        for i,b in enumerate(bars):
            if b["at"]-.001<=start<b["at"]+b["duration"]-.001:
                parts[inst,voice,i].append((round(start-b["at"],2),pitch,round(duration,2)))
                break
    patterns=Counter((k,v,tuple(phrase)) for (k,v,i),phrase in parts.items() if len(set(p[1] for p in phrase))>=2)
    repeats=sum(n-1 for n in patterns.values())
    silence=None
    if wav.exists():
        from array import array
        with wave.open(str(wav),"rb") as f:
            frames,rate,ch=f.getnframes(),f.getframerate(),f.getnchannels()
            start=max(0,frames-rate*6)
            f.setpos(start)
            pcm=array("h",f.readframes(frames-start))
            n=next((n for n,v in enumerate(reversed(pcm)) if abs(v)>33),len(pcm))
            silence=round(n/(ch*rate),3)
    rhythm=len({round(n[0],2) for n in score["notes"]})
    return (len(instruments)>=2 and repeats>0 and rhythm>=6 and silence is not None,
        f'{score.get("key","?")} · {score.get("bpm","?")} bpm · {len(bars)} bars · {rhythm} onsets · {len(lengths)} note lengths · '
        f'{", ".join(sorted(instruments))} · {repeats} repeated melodic bars · '+(f'{silence}s below −60 dBFS at end' if silence!=None else 'no WAV yet'))


def building(cells):
    grid={tuple(map(int,k.split(","))):v[0] for k,v in cells.items()}
    doors=[p for p,v in grid.items() if v in ("door","gate")]
    panes=sum("window" in v or "pane" in v or "glass" in v for v in grid.values())
    def free(x,y,z):
        return all(grid.get((x,k,z)) in (None,"door","gate") for k in range(y,y+4))
    covered=set()
    for (x,y,z),v in grid.items():
        if y>=4 and free(x,y-4,z):
            covered.add((x,z))
    entrance=False
    for x,y,z in doors:
        for dx,dz in ((0,1),(1,0),(-1,0),(0,-1)):
            if (x+dx,z+dz) not in covered or (x-dx*2,z-dz*2) in covered: continue
            if all(free(x+i*dx,y,z+i*dz) for i in range(-2,2)):
                entrance=True
    return (f'{len(cells)} cells · {len(doors)} door cells · {panes} glass cells · {len(covered)} covered headroom columns · '
        f'four-block passage {"plausible" if entrance else "unconfirmed"}')


def spoken(row):
    return [(q["name"],q["reply"]["say"]) for q in row["calls"] if q.get("reply",{}).get("say") and q["kind"]=="line"]


def check_game(row):
    source=""
    entries=[]
    choices={"left","right","up","down"} if row["id"]=="computer-0" else {"space"}
    for call in row["calls"]:
        action=call.get("reply",{})
        if call["kind"]!="code": continue
        if action.get("do")=="run" and action.get("program"):
            source=action["program"]
        if action.get("do")=="key" and action.get("name","").lower() in choices:
            entries.append(dict(source=source,key=action["name"]))
    if not entries:return False
    checks=subprocess.check_output(["node",str(Path(__file__).with_name("mind_game.mjs")),"--check"],
        input=json.dumps(entries).encode(),timeout=15)
    return any(json.loads(checks))


def judge(row,folder,rating):
    a=row["artifact"]
    kind,key=row["kind"],row["id"]
    ok=False
    if kind=="talk":
        lines=spoken(row)
        words=[re.findall(r"\w+",s.lower()) for _,s in lines]
        lengths=[len(p) for p in words] or [0]
        starters=Counter(tuple(p[:2]) for p in words if len(p)>1)
        note=(f'{len(lines)} spoken turns · {sum(n-1 for n in starters.values())} repeated two-word openings · '
              f'{min(lengths)}–{max(lengths)} words · {sum("?" in s for _,s in lines)} questions')
    elif kind=="music" and a.get("score"):
        ok,note=song(a["score"],folder/(key+".wav"))
    elif kind=="music":
        note="No scored performance reached the room."
    elif kind=="drawing":
        note=f'{len(a.get("lines",[]))} recorded marks.'
    elif kind=="computer":
        m=a.get("monitor") or {}
        note=(m.get("error") or m.get("out") or f'{m.get("frames",0)} frames')[:235]
        answer={"computer-1":"77","computer-2":"8","computer-4":"70"}.get(key)
        ok=bool(answer and not m.get("error") and re.search(r"(?<![\d.])"+answer+r"(?:\.0+)?(?![\d.])",m.get("out","")))
        if not answer:
            ok=bool(not m.get("error") and m.get("frames") and check_game(row))
            note+=" · "+("visible key response in paired replay" if ok else "no demonstrated key response")
    elif kind=="building":
        note=building(a["cells"])
    elif kind=="blocks":
        note=f'{len(a["types"])} custom types · {len(a["cells"])} placed cells · '+str(a.get("bag",{}))[:90]
    else:
        note=f'{len(a["things"])} machines · peak light {row.get("peakLight","unrecorded")} · speed {row.get("speed","unrecorded")}'
    if key in rating:
        ok,comment=rating[key]
        note+=" · "+comment
    return ok,note


def table(head,body):
    return "<table><thead><tr>"+"".join(f"<th>{escape(str(x))}</th>" for x in head)+"</tr></thead><tbody>"+"".join(
        "<tr>"+"".join(f"<td>{escape(str(x))}</td>" for x in line)+"</tr>" for line in body)+"</tbody></table>"


def timing():
    data={}
    for phase in ("before","after"):
        for r in rows(LIVE/phase/"timing.jsonl"):
            use=r.get("usage") or {}
            data[r["kind"],phase,r["warm"]]=f'{r.get("first_ms","–")} / {r["total_ms"]} / {use.get("prompt_tokens","–")}'
    return table(["Question","Before cold","After cold","Before warm","After warm"],[[k]+[
        data.get((k,p,w),"—") for w in (False,True) for p in ("before","after")] for k in sorted(set(k for k,p,w in data))])


def main():
    docs=[]
    buckets=defaultdict(list)
    openings=defaultdict(list)
    metrics=[]
    runs=sys.argv[1:] or ["live","live-r2","live-r3"]
    for run in runs:
        if run!="live" and (ROOT/run).is_dir():
            shutil.copytree(ROOT/run,LIVE/run,dirs_exist_ok=True)
    def location(run,phase):
        return LIVE/phase if run=="live" else LIVE/run/phase
    for phase in ("before","after"):
        latest={}
        for run in runs:
            folder=location(run,phase)
            for row in rows(folder/"results.jsonl"):
                latest[row["id"]]=(folder,row)
        for key,(folder,row) in sorted(latest.items()):
            kind=row["kind"]
            if kind not in KINDS:continue
            feedback=folder/"review.json"
            rating=json.loads(feedback.read_text("utf8")) if feedback.exists() else {}
            ok,note=judge(row,folder,rating)
            first,total=row.get("firstAct"),row["total"]
            buckets[kind,phase].append((ok,first,total))
            out=folder/(key+".json")
            if kind!="music":out.write_text(json.dumps(row["artifact"],ensure_ascii=False,indent=2),"utf8")
            def path(p):
                return p.relative_to(LIVE).as_posix()
            def link(file,text):
                return f'<a href="{path(file)}">{escape(text)}</a>' if file.exists() else ""
            trace=folder/(key+".jsonl")
            trace.write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows(folder/"raw.jsonl") if r["id"]==key),"utf8")
            assets=[link(trace,"Model replies"),link(out,"Artifact"),link(folder/"results.jsonl","World log")]
            target=folder/(key+".jpg")
            if row["artifact"].get("cells"):
                target=folder/(key+".svg")
                target.write_text(sections(row["artifact"]["cells"]),"utf8")
                assets.append(link(target,"Measured elevations"))
            media=f'<img loading="lazy" src="{path(target)}" alt="Board at the end of the trial">' if target.exists() else ""
            room=folder/(key+"-room.jpg")
            if room.exists():
                media=('<p>Reconstruction using the recorded cells or device in the Egg renderer. '
                       'Camera and daylight chosen for inspection.</p>'
                       f'<img loading="lazy" src="{path(room)}" alt="Recorded {kind} in the Egg renderer">'+media)
            wav=folder/(key+".wav")
            if wav.exists():media+=f'<audio controls preload="none" src="{path(wav)}"></audio>'
            if kind=="computer":
                for i,code in enumerate(row["artifact"]["programs"]):
                    source=folder/(key+f"-{i+1}.py.txt")
                    source.write_text(code,"utf8")
                    assets.append(link(source,f"Source {i+1}"))
            if kind=="talk":
                openings[phase].extend(c for c in row["calls"] if c["kind"]=="line" and c.get("reply",{}).get("say"))
                turns=spoken(row)
                transcript="\n".join(f"{n} — {s}" for n,s in turns)
                (folder/(key+".txt")).write_text(transcript,"utf8")
                assets.append(link(folder/(key+".txt"),"Transcript"))
                media+="<ol>"+"".join(f'<li><b>{escape(n)}</b> {escape(t)}</li>' for n,t in turns)+"</ol>"
                media+="<details><summary>Captions as delivered</summary>"+"".join(
                    f'<p>{w["at"]} s · {escape(w["who"])} · {escape(w["text"])}</p>' for w in row["words"])+"</details>"
            label="Pass" if ok else "Unverified or incomplete"
            tag=folder.parent.name
            title=f'{key} · {phase} · {tag} · {label}'
            stats=f'First {round(first,1) if first is not None else "—"} s · total {total:.1f} s · {row["stop"]}'
            task=str(row["tasks"][-1][-1] or "")[:340] if row["tasks"] else ""
            docs.append((kind,phase,ok,key,f'<details id="{phase}-{key}"><summary>{escape(title)}</summary><p>{escape(row.get("brief") or "")}</p>'
                f'<p>{escape(stats)}</p><p>{escape(note)}</p><p>{escape(task)}</p><nav>{" ".join(assets)}</nav>{media}</details>'))
            print(phase,key,"PASS" if ok else "—",stats,note[:170])
    for kind in KINDS:
        line=[kind]
        for phase in ("before","after"):
            entries=buckets[kind,phase]
            visible=[f for _,f,_ in entries if f is not None]
            line.extend([f'{sum(ok for ok,_,_ in entries)}/{len(entries)}' if entries else "—",
                         round(median(visible),1) if visible else "—", round(median(t for _,_,t in entries),1) if entries else "—"])
        metrics.append(line)
    text="""<!doctype html><meta charset="utf-8"><title>Leo & Nia | Live trials</title>
<style>body{background:#f6f4ec;color:#1e3336;font:17px/1.55 system-ui;max-width:1040px;margin:3rem auto;padding:0 2%}
h1{font:600 48px Georgia}h2{margin-top:2em}table{border-collapse:collapse;font-size:15px;width:100%;font-variant-numeric:tabular-nums}
td,th{padding:.53em;text-align:left;border-bottom:1px solid #c9cdc5}th{background:#18434a;color:white}
details{background:white;padding:.7em 1em;margin:.5em 0;border-radius:4px}summary{font-weight:600;cursor:pointer}
img{max-width:100%}a{color:#006156;margin-right:1em}li{padding:.3em}p{white-space:pre-wrap}audio{width:100%}</style>
<h1>Leo & Nia / Live trials</h1><p>Fictional worlds · qwen4-35b-a3b-uncensored · 48,000 context per resident</p>
<p>Latest completed trial per task. Each profile starts from an empty world. A task status alone cannot earn a pass.
The after column combines successive revisions and can include unfinished orders. Passing a calculation requires the actual output.
Passing a song requires a rendered performance with two instruments, six or more onsets and a repeated melodic bar.
Conversation quality is reviewed separately from reaching 20 turns. No score is inferred from a missing picture.
First and total are median simulated seconds, with the measured time for each model reply replayed in 0.1 s ticks.
First counts physical activity such as walking, a new screen or score, or a spoken caption in conversation.
A missing first action is excluded from the first median. Dashes indicate missing measurements.</p>"""
    notes=LIVE/"session.txt"
    if notes.exists():
        text+="<p><strong>"+escape(notes.read_text("utf-8-sig").strip())+"</strong></p>"
    text+=table(["Skill","Before ✓/tries","First s","Total s","After ✓/tries","First s","Total s"],metrics)
    if openings:
        text+="<h2>Spoken openings</h2><p>Wall time in milliseconds for line decisions with speech. The opening is the first checked sentence sent to the room. The harness captures text before voice synthesis. Each column gives a median across measured turns.</p>"
        samples=[]
        for phase,calls in openings.items():
            measured=[c for c in calls if c.get("first") is not None]
            if measured:
                samples.append([phase,len(measured),median(c["first"] for c in measured),median(c["ms"] for c in measured),
                                median(c["ms"]-c["first"] for c in measured)])
        text+=table(["Profile","Lines","Opening ms","Full reply ms","Time left after opening ms"],samples)
    text+="<h2>Prompt timing</h2><p>First generated text / full reply in milliseconds / input tokens. One pair per question. A unique prefix isolates the cold request, then the clock changes. First text can include JSON before any audible words.</p>"+timing()
    text+="<p>"+" ".join(link(LIVE/phase/"timing.jsonl",phase.title()+" timing samples") for phase in ("before","after"))+"</p>"
    for k in KINDS:
        text+=f"<h2>{k.title()}</h2>"
        if k=="drawing" and (LIVE/"replayed-sunset.jpg").exists():
            text+=('<details><summary>Offline replay of the original 24 marks · excluded from live totals</summary>'
                   '<p>Same marks, delivered at one-second intervals. First ink at 2.1 simulated seconds. '
                   'All 24 marks finished in 405 seconds. A clearly readable house and windows. '
                   'The sky has heavy outlines, the sun appears below the house and the foreground lacks depth.</p>'
                   '<img loading="lazy" src="replayed-sunset.jpg" alt="Silhouette of a house with two lit windows">'
                   '<a href="replayed-marks.json">Recorded marks</a></details>')
        editorial=LIVE/"observations.json"
        if editorial.exists():
            text+="<p>"+escape(json.loads(editorial.read_text("utf8")).get(k,""))+"</p>"
        text+="".join(d[-1] for d in sorted(docs,key=lambda d:(d[1],not d[2],d[3])) if d[0]==k)
    text+="<h2>All attempts</h2>"
    for run in runs:
        for phase in ("before","after"):
            folder=location(run,phase)
            if (folder/"raw.jsonl").exists():
                text+=f'<p>{run} · {phase} · '+link(folder/"raw.jsonl","Raw answers")+link(folder/"results.jsonl","Results")+"</p>"
                done={row["id"] for row in rows(folder/"results.jsonl")}
                pending=Counter(r["id"] for r in rows(folder/"raw.jsonl") if r["id"] not in done)
                if pending:
                    text+="<p>Partial attempts excluded from totals · "+escape(", ".join(
                        f"{key} ({n} recorded decisions)" for key,n in pending.items()))+"</p>"
                for wav in sorted(folder.glob("*.wav")):
                    text+=link(wav,wav.stem+" audio")
    (LIVE/"summary.json").write_text(json.dumps(metrics,indent=1),"utf8")
    (LIVE/"index.html").write_text(text,"utf8")


if __name__=="__main__":main()
