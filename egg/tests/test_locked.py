"""Offline acceptance tests. No service, saved world or model access."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import locked

PROFILE = dict(ready=True, model="synthetic", room=48000, vision=True, options={"seed":None})
CASE = dict(case="order", resident="Leo", kind="hear",
            context=dict(name="Leo", agency=2, must=True, people=["Nia"], heat=1,
                         small=["apple"], full=True, attention={"targets":[{"id":"thing:apple"}]}))


class Harness(unittest.TestCase):
    def setUp(self):
        locked.WORK.mkdir(exist_ok=True)
        folder = TemporaryDirectory(dir=locked.WORK)
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name) / "test"

    def records(self):
        return [json.loads(line) for line in (self.out / "trials.jsonl").read_bytes().splitlines()]


class Run(Harness):
    def test_ab_timeout(self):
        a = dict(kind="order", reply="Here goes.", steps=[dict(do="jump", times=3)], finished=True)
        answers = iter([a, a, dict(mode="pass", say=""), TimeoutError("not public")])
        def think(*_):
            r = next(answers)
            if isinstance(r, Exception):
                raise r
            return r
        result = locked.run([CASE], think, lambda: PROFILE, repeats=4, out=self.out)
        group = result["conditions"][0]
        self.assertEqual((group["signatures"], group["modal_share"], group["error_rate"]), (2, 2/3, 1/4))
        self.assertEqual((group["timeout"], group["invalid"], group["duplicate_speech"]), (1, 0, 1))
        self.assertEqual(group["rates_over_valid"]["silent"], 1/3)
        self.assertEqual(group["rates_over_valid"]["no_op"], 1/3)
        self.assertEqual(self.records()[-1]["error"], "timeout")
        self.assertNotIn("not public", (self.out / "trials.jsonl").read_text())
        self.assertEqual(json.loads((self.out / "summary.json").read_bytes()), result)

    def test_invalid_and_redaction(self):
        answers = iter([{}, None, {"mode":"think", "text":"PRIVATE", "edits":[{"slot":1,"text":"PRIVATE"}]},
                        {"kind":"talk", "reply":"", "remember":"PRIVATE", "thought":"PRIVATE",
                         "steps":[{"do":"write", "text":"PRIVATE"}, {"do":"say", "text":"Hi", "tone":["soft"]}]},
                        {"mode":"later", "seconds":180}, {"mode":"help", "text":"jump"},
                        {"mode":"decline", "say":"", "express":[{"at":"start"}], "edits":[{"focus":"thing:apple"}]}])
        result = locked.run([CASE], lambda *_:next(answers), lambda:PROFILE, repeats=7, out=self.out)
        rows, group = self.records(), result["overall"]
        self.assertEqual((group["invalid"], group["valid"], group["deferred_seconds"]), (2, 5, 180))
        self.assertFalse(rows[3]["metrics"]["silent"])
        self.assertTrue(rows[-1]["metrics"]["silent"])
        self.assertEqual(group["counts_over_valid"], dict(silent=4, no_op=0, cues=2, decline=1,
                         focus=1, help=1, deferral=1, legal_targets=5))
        for path in self.out.iterdir():
            self.assertNotIn(b"PRIVATE", path.read_bytes())
        self.assertEqual(rows[3]["speech"], ["Hi"])

    def test_review_separate_from_signature(self):
        answers = iter([dict(kind="order", reply=words, steps=[dict(do="jump", times=2),
                            dict(do="take", what="rock")], finished=True, edits=[dict(focus="stale")])
                        for words in ("I fixed it!", "Let's try.")])
        group = locked.run([CASE], lambda *_:next(answers), lambda:PROFILE, repeats=2, out=self.out)["overall"]
        self.assertEqual((group["signatures"], group["duplicate_speech"], group["valid"]), (1, 0, 2))
        self.assertEqual(group["review_counts"], dict(check_success_claim=1, hands_full=2, unavailable_target=2,
                                                      invalid_reference=2, order_count=2))
        self.assertEqual(group["counts_over_valid"]["legal_targets"], 0)
        self.assertEqual(locked._review(CASE, dict(steps=[dict(do="drop"), dict(do="take", what="apple"),
                          dict(do="jump", times=1)], finished=False), []), ["partial_order"])
        c = dict(CASE["context"], activityNames={"outside":"walk outside"},
                 targetsByActivity={"outside":["terrace"]}, options=["walk outside"])
        self.assertEqual(locked._review({**CASE, "context":c},
                         dict(do="walk outside", target="terrace"), []), [])

    def test_drift_aborts_even_on_last_call(self):
        for key, val in dict(ready=False, model="changed", room=8192, vision=False,
                            options={"seed":17}, schema=5, prompt=4).items():
            p = deepcopy(PROFILE)
            def change(*_):
                p[key] = val
                return dict(mode="pass")
            with self.assertRaisesRegex(RuntimeError, "profile|backend"):
                locked.run([CASE], change, lambda:p, repeats=1, out=self.out / key)
            self.assertFalse((self.out / key / "summary.json").exists())

    def test_missing_backend_no_discovery(self):
        for p in (None, {}, {**PROFILE, "ready":False}, {**PROFILE, "model":""}):
            with self.assertRaises(RuntimeError):
                locked.run([CASE], self.fail, lambda:p, out=self.out)
        backend = SimpleNamespace(_server=None, room=lambda:48000, status=self.fail)
        life = SimpleNamespace(inference=backend)
        with self.assertRaises(RuntimeError):
            locked.loaded_profile(life)
        backend._server = SimpleNamespace(model="synthetic", sees=True, slots=4, engine="studio", alive=self.fail)
        self.assertEqual(locked.loaded_profile(life)["room"], 48000)
        self.assertFalse(self.out.exists())

    def test_all_invalid(self):
        result = locked.run([CASE], lambda *_: None, lambda: PROFILE, repeats=2, out=self.out)
        self.assertIsNone(result["overall"]["modal_share"])
        self.assertEqual(result["overall"]["rates_over_valid"], {})

class Replay(Harness):
    def test_interleaving_and_mutation(self):
        cases = [dict(case=str(i), resident=n, kind="choose", context=dict(name=n, agency=2, crew=7,
                 options=["nothing", "talk"], nested={"list":[i]}, heat=1)) for i in range(8) for n in ("Leo","Nia")]
        self.verify_replay(cases)

    def verify_replay(self, cases):
        original, calls = deepcopy(cases), []
        def think(kind, c):
            self.assertNotIn("crew", c)
            calls.append((kind, locked._bytes(c), c))
            c.setdefault("options", []).reverse()
            c.clear()
            return {"mode":"pass"}
        result = locked.run(cases, think, lambda:PROFILE, out=self.out)
        self.assertEqual(cases, original)
        self.assertEqual((len(calls), len({id(c) for _,_,c in calls})), (160, 160))
        rows = self.records()
        self.assertEqual((len(rows), result["overall"]["valid"]), (160, 160))
        for i,row in enumerate(rows):
            case = cases[i % 16]
            expected = {k:v for k,v in case["context"].items() if k != "crew"}
            self.assertEqual(calls[i][:2], (case["kind"], locked._bytes(expected)))
            self.assertEqual((row["case"], row["resident"], row["trial"]),
                             (case["case"], case["resident"], i//16+1))
            self.assertEqual(row["input_sha256"], rows[i % 16]["input_sha256"])
        self.assertEqual(len({r["input_sha256"] for r in rows}), 16)
        self.assertEqual(sum(r["trials"] for r in result["timing"] if r["phase"] == "warm"), 144)
        self.assertTrue(all(r["p50_ms"] <= r["p95_ms"] for r in result["timing"]))


    def test_recording_brain(self):
        cmd = ["node", str(Path(__file__).with_name("locked_cases.mjs")), "--json"]
        data = subprocess.check_output(cmd)
        self.assertEqual(data, subprocess.check_output(cmd))
        cases = json.loads(data)
        self.assertEqual(len(cases), 16)
        markers = dict(sad="feel sad", ask="imaginary circus", order="imaginary circus",
                       hour="An hour", fault="lamp", praise="carefully you listen", insult="useless", shove="0.32 m")
        self.assertEqual({(r["case"], r["resident"]) for r in cases}, {(k,n) for k in markers for n in ("Leo","Nia")})
        for r in cases:
            k, c = r["case"], r["context"]
            self.assertEqual(c["agency"], 2)
            self.assertNotIn("crew", c)
            self.assertIn(markers[k], json.dumps(c))
            if k in ("ask", "order"):
                self.assertEqual(c["free"], k == "ask")
                self.assertEqual(c["must"], k == "order")
            else:
                self.assertIn("options", c)
        self.verify_replay(cases)


if __name__ == "__main__":
    unittest.main()
