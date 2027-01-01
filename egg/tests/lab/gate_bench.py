"""How long each kind of turn waits for the model, measured on the real queue with a made-up load.

No model runs. The queue is the real one (inference._Gate); only the answering time is a sleep.
Times are shown in seconds of play; the bench runs them twenty times faster.

    py -3.11 tests/lab/gate_bench.py            four places
    py -3.11 tests/lab/gate_bench.py 2          two places
"""
import random
import statistics
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import inference

FAST = 20.0
SECONDS = 180
# kind: (rank, every seconds per resident, answer seconds low..high)
LOAD = {
    "order": (-3, 12, (1.5, 2.5)),          # the host's order
    "hear": (0, 4, (1.0, 2.0)),             # conversation
    "act": (2, 0, (1.5, 3.0)),              # the next step of work, then one to three seconds of doing it
    "choose": (6, 10, (1.5, 2.5)),          # own plans
    "memo": (8, 20, (2.0, 4.0)),            # notes and summaries
    "deep": (9, 150, (40.0, 60.0)),         # deep thinking
}


def run(slots, seed=7, rotate=True, one_long=True):
    gate = inference._Gate()
    gate.ROTATE = gate.ROTATE / FAST if rotate else 1e9
    rng = random.Random(seed)
    waits = {k: [] for k in LOAD}
    lost = {k: 0 for k in LOAD}
    lock = threading.Lock()
    start = time.monotonic()
    end = start + SECONDS / FAST
    threads = []

    def one(kind, rank, span):
        asked = time.monotonic()
        try:
            gate.enter(rank, slots, 75 / FAST, long=kind == 'deep' and one_long)
        except RuntimeError:
            with lock:
                lost[kind] += 1
            return False
        try:
            with lock:
                waits[kind].append((time.monotonic() - asked) * FAST)
            time.sleep(rng.uniform(*span) / FAST)
        finally:
            gate.leave(rank, long=kind == 'deep' and one_long)
        return True

    def stream(kind, who):
        rank, every, span = LOAD[kind]
        local = random.Random(hash((kind, who, seed)) & 0xffff)
        time.sleep(local.uniform(0, max(every, 1)) / FAST)
        while time.monotonic() < end:
            if every:
                t = threading.Thread(target=one, args=(kind, rank, span), daemon=True)
                t.start()
                threads.append(t)
                time.sleep(local.uniform(.6, 1.4) * every / FAST)
            else:
                one(kind, rank, span)
                time.sleep(local.uniform(1, 3) / FAST)

    for kind in LOAD:
        for who in ("Leo", "Nia"):
            t = threading.Thread(target=stream, args=(kind, who), daemon=True)
            t.start()
            threads.append(t)
    for t in list(threads):
        t.join(SECONDS / FAST + 90 / FAST)
    time.sleep(80 / FAST)
    rows = []
    for kind in LOAD:
        w = sorted(waits[kind])
        rows.append((kind, len(w), lost[kind], statistics.median(w) if w else 0,
                     w[int(len(w) * .9)] if w else 0, w[-1] if w else 0))
    return rows


if __name__ == "__main__":
    slots = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    seeds = range(1, 6)
    print(f"{slots} places, {SECONDS} seconds of play, two residents, {len(seeds)} different loads each")
    for name, rotate, one_long in (("as before", False, False), ("background turn", True, False), ("background turn and one long thought at a time", True, True)):
        jobs = [(seed, threading.Thread()) for seed in seeds]
        found = {}
        def work(seed):
            found[seed] = run(slots, seed, rotate, one_long)
        threads = [threading.Thread(target=work, args=(seed,)) for seed in seeds]
        for th in threads:
            th.start()
        for th in threads:
            th.join()
        print(name)
        print(f"  {'kind':8}{'served':>8}{'gave up':>9}{'median wait':>13}{'9 of 10':>10}{'longest':>9}   (means of the runs; longest is the worst of all)")
        for i, kind in enumerate(LOAD):
            rows = [found[s][i] for s in seeds]
            mean = lambda k: sum(r[k] for r in rows) / len(rows)
            print(f"  {kind:8}{sum(r[1] for r in rows):>8}{sum(r[2] for r in rows):>9}{mean(3):>12.1f}s{mean(4):>9.1f}s{max(r[5] for r in rows):>8.1f}s")
