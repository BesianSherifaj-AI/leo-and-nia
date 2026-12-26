"""Use the shared screenshot service and the real drawing renderer."""
import base64
import json
from pathlib import Path
import subprocess
import sys
import zlib

ROOT=Path(__file__).resolve().parents[3]

def render(lines,path,final=False):
    data=base64.urlsafe_b64encode(zlib.compress(json.dumps(lines,separators=(",",":")).encode())).decode()
    if len(data)>28000:
        raise ValueError("Drawing exceeds shot argument size")
    subprocess.run([sys.executable,"-B","-X","utf8","../tools/shot.py",".",str(path.relative_to(ROOT)),
                    "--size","1536x1024" if final else "600x400","--page","tests/lab/mind_art.html","marks="+data],
                   check=True,cwd=ROOT,stdout=subprocess.PIPE,timeout=75)
    return "data:image/jpeg;base64,"+base64.b64encode(path.read_bytes()).decode()
