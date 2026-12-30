"""Two independent, below-normal microphone workers. No persistent audio or transcripts."""
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
from time import monotonic
from urllib.parse import unquote

from listen_models import ITEMS, LANGUAGES, MissingModel, ROOT

IDLE_SECONDS = 180


class ListenBusy(RuntimeError):
    """Retry when the selected stage has finished."""


class Stage:
    def __init__(self, name):
        self.name = name
        self.lock = threading.Lock()
        self.changed = threading.Condition()
        self.process = None
        self.deadline = 0

    def installed(self):
        if self.name == "partial":
            return (ROOT / "omni/model.int8.onnx").is_file() and (ROOT / "omni/tokens.txt").is_file()
        return any((ROOT / d / "model.bin").is_file() for d in ("small", "rapsod-ct2"))

    def start(self, language=""):
        with self.changed:
            if self.process and self.process.poll() is None:
                return self.process
            if not self.installed():
                raise MissingModel(self.name)
            flags = 0
            if os.name == "nt":
                flags = subprocess.BELOW_NORMAL_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW
            env = dict(os.environ, HF_HUB_OFFLINE="1", OMP_NUM_THREADS="4", MKL_NUM_THREADS="4",
                       OMP_WAIT_POLICY="PASSIVE", KMP_BLOCKTIME="0", OPENBLAS_NUM_THREADS="1",
                       TOKENIZERS_PARALLELISM="false")
            script = Path(__file__).with_name("listen_models.py")
            proc = subprocess.Popen([sys.executable, "-X", "utf8", "-u", str(script), self.name, language],
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    creationflags=flags, env=env)
            self.process = proc
            self.cold = True
            self.deadline = monotonic() + IDLE_SECONDS
            threading.Thread(target=self._watch, args=(proc,), daemon=True).start()
            self.changed.notify_all()
            return proc

    def _watch(self, proc):
        # One sleeping watchdog per live process. A wedged native call is bounded too.
        with self.changed:
            while self.process is proc:
                left = self.deadline - monotonic()
                if left <= 0:
                    self.process = None
                    break
                self.changed.wait(left)
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        proc.stdin.close()
        proc.stdout.close()

    def stop(self):
        with self.changed:
            self.process = None
            self.changed.notify_all()

    def read(self, raw, language="", hint="", words=()):
        if not self.lock.acquire(timeout=.25):
            raise ListenBusy("The live microphone is still processing a clause.")
        try:
            with self.changed:
                proc = self.start(language)
                self.deadline = monotonic() + (60 if self.cold else 15)
                self.cold = False
                self.changed.notify_all()
            header = json.dumps([len(raw), language, hint, words]) + "\n"
            proc.stdin.write(header.encode("ascii") + raw)
            proc.stdin.flush()
            reply = json.loads(proc.stdout.readline(24576))
            if reply.get("missing"):
                raise MissingModel(self.name)
            if reply.get("failed"):
                raise ValueError(f"Live {self.name} recognition failed.")
            return reply
        except (OSError, json.JSONDecodeError) as exc:
            self.stop()
            raise ListenBusy(f"Live {self.name} recognition stopped or timed out.") from exc
        finally:
            with self.changed:
                self.deadline = monotonic() + IDLE_SECONDS
                self.changed.notify_all()
            self.lock.release()


preview = Stage("partial")
correction = Stage("final")
_record_lock = threading.Lock()
_counts = {name: dict(calls=0, failures=0, samples=0, characters=0, ms=0)
           for name in ("activity", "partial", "final")}


def record(phase, samples, started, characters, failed):
    with _record_lock:
        row = _counts[phase]
        row["calls"] += 1
        row["failures"] += int(failed)
        row["samples"] += samples
        row["characters"] += characters
        row["ms"] += round((monotonic() - started) * 1000, 3)


def counts():
    with _record_lock:
        return {k: v.copy() for k, v in _counts.items()}


def options(query, headers):
    lang = query.get("lang", [""])[0]
    hint = query.get("hint", [""])[0]
    terms = unquote(headers.get("X-Room-Words", "")[:200]).split(",")
    return (lang if lang in LANGUAGES else "", hint if hint in ("sq", "en") else "",
            tuple(dict.fromkeys(w for w in terms if w in ITEMS)))
