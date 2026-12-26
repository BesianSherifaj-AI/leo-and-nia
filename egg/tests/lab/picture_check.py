"""Offline camera matrix or GPU checks through the shared local shot service.
Run from the working copy with --views day dusk night rain or --speed. The
latter may also be run by the integrator during inference. Never starts a model.
"""
from pathlib import Path
import argparse
import json
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
conditions = {"day":"hour=14","dusk":"hour=17.6","night":"hour=23","rain":"hour=14&weather=rain"}
sets = ["room,table,board,piano","computer,kitchen,people","meadow,village"]


def shot(folder, name, size, view, code):
    path = folder/(name+".jpg")
    command = [sys.executable, str(ROOT.parent/"tools/shot.py"), ".", str(path.relative_to(ROOT)),
               "--size",size,"--page","tests/lab/room.html","--js",code,view]
    res = subprocess.run(command,cwd=ROOT,capture_output=True,text=True,encoding="utf8",errors="replace")
    (folder/(name+".log")).write_text(res.stdout+res.stderr, encoding="utf8")
    if res.returncode:
        raise RuntimeError((res.stderr+res.stdout)[:450])
    value,status = map(json.loads,res.stdout.strip().splitlines())
    if status.get("errors"):
        raise RuntimeError(str(status["errors"])[:480])
    print(name, status["size"], status["seconds"],"s", flush=True)
    return value


def measure(path, names):
    from PIL import Image
    import numpy as np
    data = np.asarray(Image.open(path).convert("RGB"))
    frames = np.split(data,len(names),axis=1)
    return {key:{"whitePct":round(100*(im.min(-1)>=253).mean(),4),
                 "blackPct":round(100*(im.max(-1)<=2).mean(),4)} for key,im in zip(names,frames)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--views",nargs="+",choices=list(conditions))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--speed",action="store_true")
    mode.add_argument("--moving",action="store_true",help="track across the standing pair at 6 mm per frame")
    parser.add_argument("--memory",action="store_true")
    parser.add_argument("--run",default="lighting")
    args = parser.parse_args()
    timer = "tracking" if args.moving else "speed" if args.speed else None
    if not timer and not args.views and not args.memory:
        parser.error("specify --views, --speed, --moving or --memory")
    if not args.run.replace("-","").isalnum():
        parser.error("invalid run label")
    folder = ROOT/"work"/args.run
    folder.mkdir(exist_ok=True,parents=True)
    for condition in args.views or []:
        numbers = {}
        for j,cameras in enumerate(sets):
            names = cameras.split(",")
            query = conditions[condition]+"&series="+cameras+"@"+",".join(map(str,range(len(names))))
            name = f"{condition}-{j+1}"
            info = shot(folder,name,"1152x736",query,"window.lab.info()")
            if not info["bodiesReady"]:
                raise RuntimeError("Real bodies were not ready")
            numbers.update(measure(folder/(name+".jpg"),names))
            time.sleep(.5)
        (folder/(condition+".json")).write_text(json.dumps(numbers,indent=2))
        print(condition,"worst clipped %",max(sum(v.values()) for v in numbers.values()),flush=True)
    if timer or args.memory:
        timings = {}
        for quality in ["high","medium","low"]:
            size = "512x360" if quality=="low" else "1920x1080"
            query = "series=people&hour=14&quality="+quality+("&eyes" if quality=="low" else "")
            if timer:
                timings[quality] = shot(folder,quality,size,query,f"window.lab.{timer}(24)")
                print(quality,timings[quality]["gpuMs"],timings[quality]["jsSubmitMs"],flush=True)
            if args.memory:
                ledger = shot(folder,quality+"-memory",size,query+"&memory","window.lab.info().bytes")
                (folder/(quality+"-memory.json")).write_text(json.dumps(ledger,indent=2))
                print(quality,ledger,flush=True)
            time.sleep(.5)
        if timings:
            (folder/(timer+".json")).write_text(json.dumps(timings,indent=2))


if __name__=="__main__":
    main()
