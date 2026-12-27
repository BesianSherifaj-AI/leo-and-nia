"""Finds what holds up the hidden engine. Runs a copy of a save and prints the code it hangs in.

    py -3.11 egg/tests/lab/engine_watch.py --save my-copy.json --seconds 45 --model auto

The save is copied first and never changed. With `--model auto` the residents look through
their eyes, which is the heaviest part. Without a model they never look, so a test without
one cannot find a slow look. The engine page gets a debugging port on this PC only."""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parents[2]
INSIDE = """import runpy,sys
from playwright.sync_api import BrowserType
launch=BrowserType.launch
def debugged(self,*a,**k):
    k['args']=[*(k.get('args') or []),'--remote-debugging-port=%d','--remote-allow-origins=*'];return launch(self,*a,**k)
BrowserType.launch=debugged
sys.path.insert(0,%r);sys.argv=%r
runpy.run_path(sys.argv[0],run_name='__main__')"""


class Page:
    """Just enough of the browser's debugging protocol."""

    def __init__(self, url):
        self.ws, self.n = connect(url, max_size=None), 0

    def send(self, method, **params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        return self.n

    def wait(self, number=None, event=None, seconds=1.2):
        end = time.monotonic() + seconds
        while (left := end - time.monotonic()) > 0:
            try:
                answer = json.loads(self.ws.recv(timeout=left))
            except TimeoutError:
                return None
            if answer.get("method") == "Runtime.consoleAPICalled":
                print("  engine:", " ".join(str(a.get("value")) for a in answer["params"]["args"])[:300], flush=True)
            if number and answer.get("id") == number or event and answer.get("method") == event:
                return answer
        return None


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--save", type=Path)
    ask.add_argument("--seconds", type=float, default=45)
    ask.add_argument("--model", default="none")
    ask.add_argument("--port", type=int, default=18931)
    a = ask.parse_args()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        if a.save:
            shutil.copy(a.save, Path(folder) / "egg.json")
        debug = a.port + 400
        argv = [str(ROOT / "server.py"), "--port", str(a.port), "--data", folder, "--model", a.model, "--no-window"]
        egg = subprocess.Popen([sys.executable, "-X", "utf8", "-u", "-c", INSIDE % (debug, str(ROOT), argv)],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf8")
        said = []
        threading.Thread(target=lambda: said.extend(iter(egg.stdout.readline, "")), daemon=True).start()
        try:
            page = None
            for _ in range(120):
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{debug}/json", timeout=1) as r:
                        page = next((t["webSocketDebuggerUrl"] for t in json.load(r) if "worker.html" in t.get("url", "")), None)
                except OSError:
                    pass
                if page:
                    break
                time.sleep(.25)
            if not page:
                raise SystemExit("The engine page never opened.\n" + "".join(said)[-600:])
            page, start, held = Page(page), time.monotonic(), 0
            for domain in ("Debugger", "Runtime"):
                page.wait(page.send(domain + ".enable"), seconds=10)
            while time.monotonic() - start < a.seconds:
                look = page.send("Runtime.evaluate", expression="window.egg?egg.s.time:0", returnByValue=True)
                if page.wait(look):
                    time.sleep(.3)
                    continue
                held += 1
                print(f"{time.monotonic() - start:5.1f} s  the engine is held up in", flush=True)
                for _ in range(3):
                    page.send("Debugger.pause")
                    stop = page.wait(event="Debugger.paused", seconds=20)
                    if stop:
                        print("    ", " < ".join(f"{c['functionName'] or '?'}:{c['location']['lineNumber'] + 1}@{c['url'].split('/')[-1]}"
                                                 for c in stop["params"]["callFrames"][:8]), flush=True)
                    page.send("Debugger.resume")
                    time.sleep(.25)
            print(f"{held} holds of more than a second in {a.seconds:.0f} s")
        finally:
            egg.terminate()
            egg.wait(15)
            print(re.sub(r"((?:view|k)=|#)[\w-]{12,}", r"\1KEY", "".join(said))[-500:])


if __name__ == "__main__":
    main()
