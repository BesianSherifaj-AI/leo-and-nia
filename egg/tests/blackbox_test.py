import datetime as dt
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
import sys

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import blackbox


class BlackboxTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.temp.cleanup)
        self.recorder = blackbox.Recorder(self.temp.name)

    def write(self, rows, path=None):
        path = path or self.recorder.folder / (dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d-%H") + ".jsonl")
        with path.open("ab") as handle:
            for row in rows:
                handle.write(json.dumps(row, separators=(",", ":")).encode() + b"\n")
        return path

    def test_allowlist_keeps_private_text_and_secrets_out(self):
        private = {"event": "question", "phase": "end", "kind": "reply", "name": "Nia", "private": True,
                   "promptChars": 71, "answerChars": 28, "text": "TOP_SECRET_CHAT", "town": "HiddenTown",
                   "key": "fake-key", "token": "fake-token", "picture": "pixel"}
        self.assertEqual(self.recorder.add([private]), 1)
        path = next(self.recorder.folder.glob("*.jsonl"))
        raw = path.read_text(encoding="utf-8")
        for secret in ("TOP_SECRET_CHAT", "HiddenTown", "fake-key", "fake-token", "pixel"):
            self.assertNotIn(secret, raw)
        row = next(self.recorder._read(path))
        self.assertTrue(row["private"])
        self.assertEqual(row["answerChars"], 28)
        self.recorder.add([{"event": "question", "phase": "end", "name": "Nia", "kind": "reply",
                            "private": False, "answer": "api_key=SECRET_VALUE_123"}])
        rows = list(self.recorder._read(path))
        self.assertEqual(rows[-1]["answer"], "[redacted]")

    def test_free_text_and_secret_shapes_never_survive_metadata_or_answers(self):
        marker = "TownSecret_sk-abcdefghijklmnop"
        rows = [
            {"event": "host", "operation": "setting", "field": "arbitrary private words " + marker},
            {"event": "question", "name": "private words " + marker, "kind": "reply",
             "phase": "end", "answer": f"token=ABCD {marker} api_key:short"},
            {"event": "error", "category": "private words " + marker, "message": marker},
        ]
        self.assertEqual(self.recorder.add(rows), 3)
        path = next(self.recorder.folder.glob("*.jsonl"))
        raw = path.read_text(encoding="utf-8")
        self.assertNotIn(marker, raw)
        self.assertNotIn("private words", raw)
        self.assertNotIn("ABCD", raw)
        self.assertNotIn("short", raw)

    def test_settings_apply_keeps_scope_tick_and_keys_only(self):
        self.recorder.add([{"event": "host", "operation": "settings.apply",
                            "field": {"scope": "world.settings", "keys": ["auto", "powers", "private words", "token"],
                                      "tick": 45, "patch": {"auto": False}}}])
        row = next(self.recorder._read(next(self.recorder.folder.glob("*.jsonl"))))
        self.assertEqual(row["field"], {"scope": "world.settings", "keys": ["auto", "powers", "[redacted]"], "tick": 45})

    def test_retention_bounds_existing_old_files(self):
        old_max = blackbox.MAX_BYTES
        try:
            blackbox.MAX_BYTES = 500
            now = dt.datetime.now(dt.timezone.utc)
            for offset in (1, 2, 3):
                path = self.recorder.folder / ((now - dt.timedelta(hours=offset)).strftime("%Y-%m-%d-%H") + ".jsonl.gz")
                path.write_bytes(b"x" * 300)
            self.recorder._trim(now)
            kept = [p for p in self.recorder.folder.iterdir() if blackbox._stamp(p)]
            self.assertLessEqual(sum(p.stat().st_size for p in kept), 500)
        finally:
            blackbox.MAX_BYTES = old_max

    def test_hour_pack_and_partial_line_recovery(self):
        old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=2)).strftime("%Y-%m-%d-%H")
        path = self.recorder.folder / (old + ".jsonl")
        path.write_bytes(b'{"event":"hold","source":"engine"}\n{"event":"cut')
        self.recorder.add([{"event": "host", "operation": "pause"}])
        packed = path.with_suffix(".jsonl.gz")
        self.assertTrue(packed.exists())
        self.assertFalse(path.exists())
        self.assertEqual(len(list(self.recorder._read(packed))), 1)

    def test_size_and_age_limits(self):
        old_max, old_active = blackbox.MAX_BYTES, blackbox.ACTIVE_BYTES
        try:
            blackbox.MAX_BYTES, blackbox.ACTIVE_BYTES = 500, 1000
            now = dt.datetime.now(dt.timezone.utc)
            first = self.recorder.folder / ((now - dt.timedelta(hours=2)).strftime("%Y-%m-%d-%H") + ".jsonl.gz")
            second = self.recorder.folder / ((now - dt.timedelta(hours=1)).strftime("%Y-%m-%d-%H") + ".jsonl.gz")
            first.write_bytes(b"a" * 300)
            second.write_bytes(b"b" * 300)
            ancient = self.recorder.folder / ((now - dt.timedelta(days=15)).strftime("%Y-%m-%d-%H") + ".jsonl.gz")
            ancient.write_bytes(b"c")
            self.recorder._trim(now)
            kept = [p for p in self.recorder.folder.iterdir() if blackbox._stamp(p)]
            self.assertLessEqual(sum(p.stat().st_size for p in kept), 500)
            self.assertFalse(ancient.exists())
            self.assertFalse(first.exists())
        finally:
            blackbox.MAX_BYTES, blackbox.ACTIVE_BYTES = old_max, old_active

    def test_diagnosis_finds_made_up_faults(self):
        now = dt.datetime.now(dt.timezone.utc)
        at = lambda seconds: (now - dt.timedelta(seconds=seconds)).isoformat(timespec="milliseconds")
        rows = [
            *[{"event": "question", "phase": "end", "name": "Nia", "kind": "choose", "refused": True, "at": at(i)} for i in (12, 10, 8)],
            {"event": "question", "phase": "start", "name": "Leo", "kind": "reply", "at": at(90)},
            {"event": "pose", "name": "Nia", "op": "walk", "x": 1, "y": 0, "z": 2, "world": 1, "at": at(25)},
            {"event": "pose", "name": "Nia", "op": "walk", "x": 1, "y": 0, "z": 2, "world": 22, "at": at(1)},
            {"event": "speech", "phase": "start", "name": "Leo", "hash": "1234abcd", "characters": 23, "at": at(5)},
            {"event": "speech", "phase": "start", "name": "Nia", "hash": "1234abcd", "characters": 23, "at": at(4)},
            {"event": "speech", "phase": "start", "name": "Leo", "hash": "1234abcd", "characters": 23, "at": at(3)},
            {"event": "viewer", "page": "studio", "fps": 30, "memoryMB": 100, "at": at(3)},
            {"event": "viewer", "page": "studio", "fps": 38, "memoryMB": 205, "at": at(2)},
            {"event": "limit", "kind": "joint", "op": "reach", "at": at(1)},
        ]
        self.write(rows)
        rules = {item["rule"] for item in self.recorder.diagnose(1)}
        self.assertTrue({"same refusal three times or more", "no answer over 60 s", "action standing still over 20 s",
                         "two voices at once", "repeated sentence", "speed under 45 pictures/s", "growing memory", "limits hit"} <= rules)

    def test_report_contains_diagnosis_and_recent_rows(self):
        self.write([{"event": "limit", "kind": "speed", "op": "run", "at": dt.datetime.now(dt.timezone.utc).isoformat()}])
        path = self.recorder.report(1)
        with zipfile.ZipFile(path) as archive:
            self.assertIn("diagnosis.txt", archive.namelist())
            self.assertIn("limits hit", archive.read("diagnosis.txt").decode("utf-8"))
            self.assertTrue(any(name.startswith("blackbox/") for name in archive.namelist()))

    def test_pairs_concurrent_questions_and_ignores_expected_stillness_and_old_echoes(self):
        now = dt.datetime.now(dt.timezone.utc)
        def row(event, seconds, **values):
            return {"event": event, "at": (now - dt.timedelta(seconds=seconds)).isoformat(), "name": "Leo", **values}
        self.write([
            row("question", 180, phase="start", kind="asked", id=1),
            row("question", 120, phase="start", kind="asked", id=2),
            row("question", 115, phase="end", kind="asked", id=2, waitMs=5000),
            row("pose", 110, op="walk", world=1), row("action", 109, phase="end", op="walk"),
            row("pose", 90, op="walk", world=30),
            row("speech", 85, phase="start", id=7, characters=18, hash="fedc1234"),
            row("pose", 80, op="draw", world=31), row("pose", 45, op="draw", world=60),
            row("speech", 15, phase="start", id=8, characters=18, hash="fedc1234"),
            row("speech", 7, phase="start", id=9, characters=3, hash="dead1234"),
            row("speech", 5, phase="start", id=10, characters=3, hash="dead1234"),
        ])
        issues = self.recorder.diagnose(1)
        self.assertEqual([item["rule"] for item in issues], ["no answer over 60 s"])
        self.assertEqual(issues[0]["rows"][0]["id"], 1)


if __name__ == "__main__":
    unittest.main()
