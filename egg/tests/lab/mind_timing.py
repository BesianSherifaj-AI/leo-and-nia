"""Cold and warm prompt pairs in a fictional room. Run through the model slot."""
import json
import os
import subprocess
import sys
import time
from mind_trials import MODEL, PY, ROOT, WORK, prepare


def run():
    before = "--before" in sys.argv
    sys.path.insert(0, str(prepare() if before else ROOT/"egg"))
    import life, inference, studio
    from mind_prompts import contexts
    folder = WORK/"live"/("before" if before else "after")
    folder.mkdir(parents=True,exist_ok=True)
    out = folder/"timing.jsonl"
    present = {json.loads(line)["kind"] for line in out.read_text("utf8").splitlines()
               if json.loads(line)["warm"]} if out.exists() else set()
    due = time.monotonic()+675
    server = inference._Studio(MODEL,MODEL,MODEL,1,48000,False,False,seen=time.monotonic())
    server.alive = lambda: any(m.get("id")==MODEL and m.get("state")=="loaded"
        for m in studio.request("/api/v0/models").get("data",[]))
    inference._server = server
    request = server.request
    def measure(path,payload,timeout,**kw):
        # A fresh first line for this pair avoids borrowing a previous run's cache.
        payload["messages"][0]["content"] = tag + payload["messages"][0]["content"]
        def first(draft):
            sample["first_ms"] = round(1000*(time.monotonic()-start))
            return True
        payload.update(stream=True,stream_options={"include_usage":True})
        response = request(path,payload,min(timeout,max(1,due-time.monotonic())),draft=first)
        sample.update(raw=response["choices"][0]["message"]["content"],usage=response.get("usage"),
                      finish=response["choices"][0]["finish_reason"])
        raise StopIteration
    server.request=measure
    for kind,c in contexts():
        if kind in present:
            continue
        tag = f"Trial {time.time_ns()}.\n"
        for warm in (False,True):
            if time.monotonic()>due-40:
                return
            if not server.alive():
                raise SystemExit("Requested model is no longer loaded.")
            sample=dict(kind=kind,warm=warm,model=MODEL)
            c["where"]=c.get("where","").replace("14:00","14:01" if warm else "14:00")
            c["story"]=[x.replace("14:00","14:01" if warm else "14:00") for x in c["story"]]
            start=time.monotonic()
            try:
                life.think(kind,c)
            except StopIteration:
                pass
            sample["total_ms"]=round(1000*(time.monotonic()-start))
            with out.open("a",encoding="utf8") as stream:
                print(json.dumps(sample),file=stream)
        print(kind,sample.get("first_ms"),sample["total_ms"],flush=True)


if __name__=="__main__":
    if not os.environ.get("EGG_MIND_BATCH"):
        sys.exit(subprocess.run([*PY,"../tools/slot.py","model","--",*PY,*sys.argv],
                                cwd=ROOT,env=dict(os.environ,EGG_MIND_BATCH="1")).returncode)
    run()
