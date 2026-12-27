"""Offline prefill scheduling with an occupied slot and a real foreground queue."""
import os
from pathlib import Path
import sys
import threading
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "egg"))
with patch.dict(os.environ, USERPROFILE=str(ROOT / "work")):
    import inference
    import life
    import mind


def messages(name, page="Public memory"):
    return [dict(role="system", content=f"You are {name}."),
            dict(role="user", content=page),
            dict(role="user", content=[dict(type="text", text="private"),
                                       dict(type="image_url", image_url={"url": "not for prefill"})])]


class Prefill(unittest.TestCase):
    def setUp(self):
        mind.clear_pages()
        self.calls = []
        self.gate = inference._Gate()
        self.stats = {"turns": 0, "last": 0, "recent": []}
        self.server = SimpleNamespace(request=self.request, slots=1, pin={}, context=16384, engine="studio")
        self.enterContext(patch.multiple(inference, _server=self.server, _gate=self.gate,
                                         _stats=self.stats, _pending={}, _fast_thinking=True, _warming=False))

    def request(self, path, payload, **kwargs):
        self.calls.append(payload)
        return {"usage": {"prompt_tokens": 81, "completion_tokens": 1}}

    def drained(self):
        with self.gate.ready:
            self.assertTrue(self.gate.ready.wait_for(lambda: not inference._warming, 5))
        self.assertEqual(self.gate.busy, 0)

    def test_off_is_immediate_and_does_not_load_anything(self):
        self.gate.enter(2, 1, 1)
        self.assertTrue(inference.warm(messages("Leo")))
        with patch.object(inference, "status", return_value={}), patch.object(inference, "_open") as load:
            inference.start({"fastThinking": False}, None)
            load.assert_not_called()
        self.gate.leave(2)
        self.drained()
        self.assertFalse(inference.warm(messages("Leo")))
        self.assertEqual(self.calls, [])

    def test_only_newest_public_prefix_once_when_idle(self):
        self.gate.enter(2, 1, 1)
        inference.warm(messages("Leo", "forgotten"))
        for name in ["Leo", "Nia"]:
            self.assertTrue(inference.warm(messages(name)))
        self.assertFalse(self.calls)
        self.gate.leave(2)
        self.drained()
        self.assertEqual(len(self.calls), 2)
        for call, name in zip(self.calls, ["Leo", "Nia"]):
            self.assertEqual(call["messages"][:2], messages(name)[:2])
            self.assertEqual(call["messages"][2], dict(role="user", content="."))
            self.assertEqual(call["max_tokens"], 1)
        self.assertEqual(self.stats["turns"], 2)
        self.assertEqual(inference._latency(self.stats["recent"])["promptTokens"], 162)

    def test_waiter_precedes_prefill_even_if_queued_later(self):
        self.gate.enter(2, 1, 1)
        inference.warm(messages("Leo"))
        started, release = threading.Event(), threading.Event()
        def host():
            self.gate.enter(-3, 1, 4)
            started.set()
            release.wait(5)
            self.gate.leave(-3)
        thread = threading.Thread(target=host)
        thread.start()
        try:
            with self.gate.ready:
                self.assertTrue(self.gate.ready.wait_for(lambda: bool(self.gate.line), 1))
            self.gate.leave(2)
            self.assertTrue(started.wait(3))
            self.assertFalse(self.calls)
        finally:
            release.set()
            thread.join(5)
        self.drained()
        self.assertEqual(len(self.calls), 1)

    def test_crowd_has_bounded_queue_and_nearby_startup(self):
        self.gate.enter(2, 1, 1)
        names = ["Resident " + chr(65+i) for i in range(20)]
        for i, name in enumerate(names):
            life.think("warm", dict(name=name, crew=20, distant=i >= 3, agency=2))
        self.assertEqual(len(inference._pending), 3)
        for name in names:
            inference.warm(messages(name))
        self.assertEqual(len(inference._pending), 4)
        self.gate.leave(2)
        self.drained()
        self.assertEqual(len(self.calls), 4)

    def test_first_page_day_and_forgetting_but_not_every_thought(self):
        facts = dict(name="Leo", agency=2, crew=2, day=1, story=["Old row"])
        with patch.object(inference, "decide", return_value={"wait": "pass"}):
            for kind, extra in [("choose", {}), ("line", {"story": ["Old row", "New row"]}),
                                ("act", {"story": []}), ("reply", {"day": 2}),
                                ("line", {"day": 3, "fastThinking": False})]:
                life.think(kind, {**facts, **extra})
                self.drained()
        self.assertEqual(len(self.calls), 3)
        self.assertNotIn("Old row", self.calls[1]["messages"][1]["content"])

    def test_plain_immediate_steps_and_nested_schedules(self):
        ctx = dict(name="Nia", agency=2, source="host", must=True, clock="11:00:00", people=["Leo"])
        with patch.object(inference, "decide", return_value={"steps": [{"do":"look", "at":"Leo"}], "finished":False}) as model:
            row = life.think("hear", ctx)
        self.drained()
        self.assertEqual((row["kind"], row["steps"], row["finished"]), ("order", [{"do":"look","at":"Leo"}], False))
        import resident
        schema = model.call_args.args[1]
        def fits(**fields):
            return resident._fits({"steps":[{"do":"look","at":"Leo", **fields}], "finished":False}, schema)
        self.assertTrue(fits())
        self.assertFalse(fits(when="now"))
        self.assertFalse(fits(timing={"in":2}))
        self.assertTrue(resident._fits({"kind":"order", "steps":[{"do":"look", "at":"Leo", "timing":{"in":2}}],
                                        "finished":False}, schema))

    def test_project_opener_only_has_its_own_options(self):
        ctx = dict(name="Leo", agency=2, source="host", must=True, text="A long project", available=["music", "computer"])
        with patch.object(inference, "decide", return_value={"start":"computer","screen":"linux"}) as model:
            result = life.think("hear", ctx)
        self.drained()
        self.assertEqual(result["steps"], [dict(do="start", activity="computer", idea=ctx["text"], screen="linux")])
        self.assertFalse(result["finished"])
        self.assertEqual(model.call_args.kwargs, dict(temperature=.35, tokens=1280, rank=-3))
        import resident
        self.assertFalse(resident._fits({"start":"music", "screen":"linux"}, model.call_args.args[1]))


if __name__ == "__main__":
    unittest.main()
