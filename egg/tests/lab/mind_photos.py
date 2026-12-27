"""Render recorded trial geometry in the production renderers. No model calls.

py -3.11 -B egg/tests/lab/mind_photos.py m36-matrix/after own-0 building-1
An earlier record without a saved source uses its final draft, labelled as such.
"""
import base64
import json
import subprocess
import sys
import zlib
from mind_render import ROOT, render


def photograph(folder, row):
    a, name = row["artifact"], row["id"]
    if row["kind"] == "own" and a.get("source"):
        saved = a.get("savedSource")
        path = folder / (name + ("-saved.jpg" if saved else "-draft.jpg"))
        if not path.exists():
            render({"modelSource": saved or a["source"]}, path, True)
        print(path.name)
    if row["kind"] == "building" and a.get("cells"):
        path = folder / (name + "-site.jpg")
        if path.exists():
            return
        axes = list(zip(*(map(int, key.split(",")) for key in a["cells"])))
        x,y,z = [(min(v)+max(v)+1)/4 for v in axes]
        size = max(2, max(max(v)-min(v)+1 for v in axes)/2)
        payload = dict(cells=a["cells"], forms=a.get("forms",[]))
        data = base64.urlsafe_b64encode(zlib.compress(json.dumps(payload).encode())).decode()
        if len(data)>26000:
            raise ValueError("Site exceeds shot argument size")
        options = (f"setup=mind_site.mjs&pos={x+size:.2f},{y+.8*size:.2f},{z+1.4*size:.2f}"
                   f"&at={x:.2f},{y:.2f},{z:.2f}&fov=47&hour=14&site="+data)
        subprocess.run([sys.executable,"-B","-X","utf8","../tools/shot.py",".",str(path.relative_to(ROOT)),
                        "--size","1440x900","--page","tests/lab/room.html",options],cwd=ROOT,check=True,timeout=90)
        print(path.name)


if __name__ == "__main__":
    folder = ROOT/"work"/sys.argv[1]
    for line in (folder/"results.jsonl").read_text("utf8").splitlines():
        row = json.loads(line)
        if row["id"] in sys.argv[2:]:
            photograph(folder,row)
