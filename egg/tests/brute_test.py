"""Seeded, offline stress checks for Python resident turns."""
import json
import random
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import life
import server
from inference import TooLong


def context(name, peer, marker):
    return {
        "agency": 2, "name": name, "peer": peer, "cast": [peer], "persona": "curious",
        "people": [peer, "You"], "source": "self", "private": True,
        "guidance": "Private test marker " + marker,
        "options": ["draw", "nothing"], "available": ["draw", "walk", "rest"],
        "places": ["computer", "piano"], "small": ["pen"], "usable": ["switch"],
        "activityNames": {"draw": "draw", "rest": "nothing"},
        "targetsByActivity": {"draw": ["board:a"], "rest": ["bench"]},
        "kinds": ["wood"], "plain": ["wood"], "free": [1, 3, 7],
        "grid": "1 O 3 X X O 7 O X", "pantry": ["apple"], "stock": "1 apple",
        "task": "Consider what is available now.",
        "attention": {"targets": [], "focus": "", "detail": [], "fringe": [],
                      "interrupts": [], "working": []},
        "story": [f"Earlier measured event {n}: the room was quiet." for n in range(240)],
        "history": ["A bounded earlier note. " * 20 for _ in range(8)],
        "today": ["A recent ordinary event. " * 12 for _ in range(30)],
        "near": ["hidden test color"], "heard": ["hidden test sound"],
        "text": "What would you like to do?", "subject": "Private test question",
        "feedback": "The measured value was 3.", "eyeLine": "Current eye facts. " * 8,
    }


def content_text(messages):
    parts = []
    for message in messages:
        body = message["content"]
        if isinstance(body, str):
            parts.append(body)
        else:
            parts.extend(part.get("text", "") for part in body if part.get("type") == "text")
    return "\n".join(parts)


class FakeMind:
    """One scripted malformed or valid reply, followed by a safe pass on retry."""
    def __init__(self):
        self.pending = None
        self.calls = []

    def prime(self, value):
        self.pending = value

    def decide(self, messages, schema, **options):
        self.calls.append((messages, schema, options))
        value, self.pending = self.pending, None
        if isinstance(value, BaseException):
            raise value
        if value is not None:
            return value
        return {"wait": "pass"}


VALID = {
    "choose": {"do": "nothing", "minutes": 0, "posture": "keep"},
    "act": {"steps": [{"do": "look", "at": "piano"}], "then": "finished"},
    "hear": {"kind": "talk", "reply": "A quiet answer."},
    "reply": {"say": "A quiet answer."},
}


class BrutePythonTest(unittest.TestCase):
    def test_fake_minds_seeds_31_to_60(self):
        fake = FakeMind()
        room = [4096]
        model = SimpleNamespace(room=lambda: room[0], decide=fake.decide)
        malformed = [
            "not JSON at all",
            "{wait:pass,}",
            '{"wait":"pass"} {"wait":"later 2"}',
            {"wait": []},
            {"steps": [{"do": "take", "what": "missing"}], "then": "finished"},
            TooLong("The fake answer exceeded its limit."),
            {"mind": "pass"},  # Legacy replies remain readable.
        ]
        turns = retries = valid = 0
        markers = []
        with patch.object(life, "inference", model):
            for seed in range(31, 61):
                before_seed = turns
                rng = random.Random(seed)
                residents = 2 + seed % 7
                cases = [*malformed, "valid"]
                rng.shuffle(cases)
                for person in range(residents):
                    name = "Leo" if person == 0 else f"Nia{person}"
                    peer = "Nia1" if person == 0 else "Leo"
                    for turn, case in enumerate(cases):
                        kind = ("choose", "act", "hear", "reply")[(seed + person + turn) % 4]
                        marker = f"private-{seed}-{person}-{turn}"
                        markers.append(marker)
                        c = context(name, peer, marker)
                        if case == "valid":
                            raw = VALID[kind]
                            valid += 1
                        else:
                            raw = case
                        fake.prime(raw)
                        count_before = len(fake.calls)
                        try:
                            result = life.think(kind, c)
                        except Exception as exc:
                            self.fail(f"seed {seed}, resident {person}, turn {turn}, {kind}: {type(exc).__name__}: {exc}")
                        self.assertGreaterEqual(len(fake.calls) - count_before, 1,
                                                f"seed {seed}, resident {person}, turn {turn}: model not called")
                        attempts = fake.calls[count_before:]
                        retries += max(0, len(attempts) - 1)
                        for messages, _, options in attempts:
                            prompt = content_text(messages)
                            self.assertIn(marker, prompt, f"seed {seed}: private context missing from own prompt")
                            self.assertIn("Private channel", messages[-1]["content"], f"seed {seed}: channel label missing")
                            self.assertNotIn(marker, content_text(messages[:2]), f"seed {seed}: private context cached")
                            self.assertLess(len(prompt), 7000, f"seed {seed}: small-model prompt exceeded 7000 chars")
                            self.assertLessEqual(options["tokens"], 900, f"seed {seed}: small-model output budget exceeded")
                            self.assertEqual(sum(other in prompt for other in markers[:-1]), 0,
                                             f"seed {seed}: another resident's private marker leaked")
                        json.dumps(result, ensure_ascii=False, allow_nan=False)
                        if case == "valid":
                            self.assertNotEqual(result.get("mode"), "pass", f"seed {seed}: clear reply was discarded")
                            if kind == "choose":
                                self.assertEqual(result.get("do"), "nothing", f"seed {seed}: choose changed")
                            elif kind == "act":
                                self.assertEqual(result.get("steps", [{}])[0].get("do"), "look", f"seed {seed}: act changed")
                            elif kind == "hear":
                                self.assertEqual(result.get("kind"), "talk", f"seed {seed}: hear changed")
                            else:
                                self.assertEqual(result.get("say"), "A quiet answer.", f"seed {seed}: reply changed")
                        elif case != {"mind": "pass"}:
                            self.assertFalse({"do", "steps", "workshop", "strokes", "blocks", "moves", "program"} & result.keys(),
                                             f"seed {seed}: invalid reply produced work")
                        turns += 1
                # Keep the seed visible when a regression is narrowed from CI output.
                self.assertGreater(turns, before_seed, f"seed {seed}: no turns ran")
        self.assertGreater(turns, 500)
        self.assertGreater(retries, 20)
        self.assertGreater(valid, 20)
        residents_total = sum(2 + seed % 7 for seed in range(31, 61))
        self.assertEqual(turns, residents_total * (len(malformed) + 1))
        self.assertEqual(valid, residents_total)
        print(f"python brute: seeds=31-60 residents={residents_total} turns={turns} valid={valid} retries={retries}")

    def test_legacy_save_envelope_round_trips_without_new_fields(self):
        old = {
            "version": 1,
            "people": {"Leo": {"name": "Leo", "outfit": "blue shirt"}},
            "items": {}, "minds": {}, "session": "old-session", "chat": [],
        }
        server.check(old)
        loaded = json.loads(json.dumps(old, ensure_ascii=False, allow_nan=False))
        server.check(loaded)
        self.assertEqual(loaded, old)
        self.assertNotIn("focus", loaded["people"]["Leo"])


if __name__ == "__main__":
    unittest.main()
