"""Offline checks for one-turn decisions, grammar equivalence and slot use."""
import copy
import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
with patch.dict(os.environ, USERPROFILE=str(EGG.parent / "work"), PATH=""):
    import inference
    import life
    import resident

BASE = dict(name="Leo", agency=2, source="host", must=True, people=["Nia"], places=["table"],
            small=["orange"], attention=dict(targets=[], working=[]))


def expand(rule, definitions):
    if isinstance(rule, dict):
        if "$ref" in rule:
            ref = rule["$ref"]
            assert ref.startswith("#/$defs/")
            return definitions[ref.split("/")[-1]]
        return {k: expand(v, definitions) for k, v in rule.items() if k != "$defs"}
    if isinstance(rule, list):
        return [expand(v, definitions) for v in rule]
    return rule


class QuickTest(unittest.TestCase):
    def turn(self, raw, kind="hear", **options):
        self.schema = None
        before = copy.deepcopy(raw)
        def decide(messages, schema, **kw):
            self.schema = schema
            self.messages = messages
            return raw
        with patch.object(inference, "room", return_value=48000), patch.object(inference, "decide", side_effect=decide) as ask:
            result = life.think(kind, dict(BASE, **options))
        self.assertEqual(ask.call_count, 1)
        self.assertEqual(raw, before)
        self.assertTrue(resident._fits(raw, self.schema))
        return result

    def test_face_library_has_its_own_private_prompt_line(self):
        self.turn(dict(answer=""), shows="chin up", faceMemory="Own faces: private wink")
        context = self.messages[-1]["content"]
        self.assertIn("What others can see on you: chin up", context)
        self.assertIn("Your private face library. Own faces: private wink", context)
        self.assertNotIn("private wink", next(line for line in context.splitlines() if "What others can see" in line))

    def test_missing_completion_flag_retries_before_any_step_is_dispatched(self):
        for must, kind in ((True, "order"), (False, "yes")):
            plan = dict(kind=kind, steps=[dict(do="jump", times=1), dict(do="turn", degrees=90),
                                          dict(do="jump", times=1)])
            with patch.object(inference, "room", return_value=48000), patch.object(
                    inference, "decide", side_effect=[plan, dict(plan, finished=True)]) as ask:
                result = life.think("hear", dict(BASE, must=must, free=not must))
            self.assertEqual(ask.call_count, 2)
            self.assertEqual(result["steps"], plan["steps"])
            self.assertIs(result["finished"], True)
            self.assertIn("Include finished", str(ask.call_args.args[0]))

    def test_only_one_explicit_step_and_the_same_checks_as_a_long_plan(self):
        for short, step in (({"jump": 3}, dict(do="jump", times=3)),
                            ({"look": "Nia"}, dict(do="look", at="Nia")),
                            ({"sidestep": -1}, dict(do="walk", forward=0, right=-1)),
                            ({"turn": 90}, dict(do="turn", degrees=90)),
                            ("stand", dict(do="stand")),
                            ({"take": "orange"}, dict(do="take", what="orange"))):
            fast = self.turn({"quick": short})
            full = self.turn(dict(kind="order", steps=[step], finished=True))
            self.assertEqual(fast, full)
            self.assertFalse(resident._fits(dict(kind="order", steps=[step]), self.schema))
        for raw in (dict(quick={"jump": 0}), dict(quick={"sidestep": 7}), dict(quick="eat"),
                    dict(quick={"look": "absent"}), dict(quick={"look": "Nia", "jump": 3}),
                    dict(quick={"jump": 1}, finished=False), dict(quick="stand", kind="order"),
                    dict(quick="stand", mind="pass"), dict(answer="yes", steps=[])):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                self.turn(raw)
        with self.assertRaises(ValueError):
            self.turn({"quick": {"take": "orange"}}, full=True)

    def test_a_short_answer_can_open_a_project_and_leaves_it_open(self):
        # A live run answered a cottage with one step aside, the short form had no project in it.
        order = "Build a walk-in garden cottage outside."
        for must, kind in ((True, "order"), (False, "yes")):
            r = self.turn(dict(quick={"start": "outside build"}, reply="On my way."), must=must, text=order,
                          options=["nothing", "draw", "outside build"])
            self.assertEqual((r["kind"], r["finished"]), (kind, False))
            self.assertEqual(r["steps"], [dict(do="start", activity="outside build", idea=order)])
        with self.assertRaises(ValueError):
            self.turn(dict(quick={"start": "flying"}), text=order, options=["draw"])

    def test_using_a_thing_on_itself_or_the_ground_is_using_it(self):
        for at in ("ground", "base", "Itself", "nothing"):
            raw = dict(steps=[dict(do="use", what="base", at=at)], then="keep going")
            with patch.object(inference, "room", return_value=48000), patch.object(inference, "decide", return_value=raw):
                r = life.think("act", dict(BASE, usable=["base"], small=["base"], task="Make a lamp"))
            self.assertEqual(r["steps"][0]["at"], "nothing")

    def test_line_breaks_escaped_twice_are_line_breaks(self):
        import ability_place
        self.assertEqual(ability_place.route(dict(program="place('stone',1,0,1)\\nplace('stone',2,0,1)")),
                         "place('stone',1,0,1)\nplace('stone',2,0,1)")
        text = 'print("a (b)\\n")'
        self.assertEqual(ability_place.route(dict(program=text)), text)

    def test_speech_silence_private_cues_and_authority(self):
        for must in (True, False):
            r = self.turn(dict(quick={"look": "Nia"}, reply="[nod]", when="after"), must=must)
            self.assertEqual(r["kind"], "order" if must else "yes")
            self.assertTrue(r["finished"] and r["express"])
            self.assertEqual(r["when"], "after")
        self.assertEqual(self.turn(dict(quick="stand"), source="viewer")["kind"], "yes")
        for line in ("", "Nia.", "[nod]"):
            r = self.turn(dict(answer=line), must=False, free=True, private=True)
            self.assertEqual((r["kind"], r["steps"]), ("talk", []))
            self.assertEqual(r["reply"], line if line != "[nod]" else "")
            self.assertEqual(bool(r.get("express")), line == "[nod]")
        with self.assertRaises(ValueError):
            self.turn(dict(answer="Private"), muted=True)
        self.assertEqual(self.turn(dict(wait="decline"), kind="act")["mode"], "decline")
        r = self.turn(dict(kind="order", steps=[dict(do="jump", times=2)], finished=False))
        self.assertFalse(r["finished"])

    def test_only_local_single_level_grammar_references(self):
        targets = [dict(id="thing:place:station-" + str(i), label="station") for i in range(10)]
        for kind, raw in (("hear", dict(quick="stand")), ("site", dict(then="give up")),
                          ("act", dict(steps=[], then="finished")), ("choose", dict(do="nothing")),
                          ("code", dict(do="leave"))):
            self.turn(raw, kind=kind, attention=dict(targets=targets), places=["table " + str(i) for i in range(60)],
                      options=["nothing", "draw"], kinds=["wood", "stone"], workshop=dict(rev=1, kind="solid"))
            initial = copy.deepcopy(self.schema)
            wire = inference._wire(self.schema)
            self.assertEqual(self.schema, initial)
            self.assertNotIn('"$ref"', json.dumps(wire["$defs"]))
            canonical = {"type": "object", "anyOf": initial["anyOf"]}
            self.assertEqual(expand(wire, wire["$defs"]), canonical)
            self.assertLess(len(json.dumps(wire)), len(json.dumps(canonical)))
        self.turn(dict(quick="stand"), places=["door"])
        self.assertNotIn("station-1", json.dumps(inference._wire(self.schema)))

    def test_every_kind_reuses_its_residents_system_and_memory(self):
        prefixes = {}
        for kind, raw in (("hear", dict(quick="stand")), ("act", dict(steps=[], then="finished")), ("choose", dict(do="nothing", minutes=1))):
            for name, peer in (("Leo", "Nia"), ("Nia", "Leo")):
                self.turn(raw, kind=kind, name=name, people=[peer], persona="Persona of " + name, options=["nothing", "draw"])
                self.assertEqual([m["role"] for m in self.messages], ["system", "user", "user"])
                head, page = (m["content"] for m in self.messages[:2])
                prefix = (head.encode(), page.encode())
                self.assertEqual(prefix, prefixes.setdefault(name, prefix))
                self.assertIn("You are " + name + ".", head)
                self.assertNotIn("Host Order.", head)
        self.assertNotEqual(prefixes["Leo"], prefixes["Nia"])

    def test_work_keeps_the_full_tool_manual_and_observation_first(self):
        self.turn(dict(then="give up"), kind="site", kinds=["blue", "lamp"], plain=["blue", "pink"],
                  view="", shapes="")
        head, page, current = (m["content"] for m in self.messages)
        self.assertIn("Plain blocks: blue.", current)
        self.assertNotIn("Plain blocks: blue.", head + page)
        self.assertNotIn("{blocks}", current)
        self.assertIn("A single block has equal corners", current)
        edit = next(w for w in self.schema["anyOf"] if "place" in w["required"])
        self.assertEqual(list(edit["properties"])[:2], ["see", "place"])
        self.turn(dict(then="give up"),kind="site",kit="Tray empty.",blockForms=["arch","slab","custom"])
        self.assertIn("Allowed form values: arch, slab, custom.", self.messages[-1]["content"])
        self.turn(dict(then="give up"),kind="site",ownBlocks=["Spoke"])
        self.assertIn("There is no op place",self.messages[-1]["content"])
        self.turn(dict(do="leave"), kind="code", workshop=dict(rev=0, kind="", summary="Empty editor."))
        current = self.messages[-1]["content"]
        self.assertIn("Solid tools:", current)
        self.assertIn("Assembly tools:", current)
        self.assertNotIn("The Egg Python app runs a Python subset", current)
        for app,shown,hidden in [("code","The Egg Python app runs a Python subset", "Machine editor"),
                                 ("games","def frame(dt)", "Design example:"),
                                 ("printer","Design example:","def frame(dt)"),
                                 ("workshop","Machine editor","def frame(dt)")]:
            self.turn(dict(do="leave"), kind="code", app=app,workshop=dict(rev=0,kind="",summary="Empty editor."))
            current = self.messages[-1]["content"]
            self.assertIn(shown, current)
            self.assertNotIn(hidden, current)


class RoomTest(unittest.TestCase):
    def test_the_own_model_gets_room_for_the_full_instructions_when_memory_is_free(self):
        file = Path("model.gguf")
        rows = [dict(key="nine", file=str(file))]
        size = lambda key, context, slots: context / 32768
        for free, wanted in ((11.6, [16384, 6144]), (11.0, [6144])):
            with patch.dict(inference._files, {"9B": (file, None)}, clear=True), \
                 patch.object(inference.studio, "catalog", return_value=rows), patch.object(inference.studio, "estimate", size):
                self.assertEqual(inference._shares("9B", 4, SimpleNamespace(fits=lambda need: need <= free)), wanted)
        with patch.dict(inference._files, {"9B": (file, None)}, clear=True), patch.object(inference.studio, "catalog", side_effect=OSError):
            self.assertEqual(inference._shares("9B", 4, SimpleNamespace(fits=lambda need: True)), [6144])


class SlotsTest(unittest.TestCase):
    def test_a_running_order_already_uses_the_reserved_slot(self):
        gate = inference._Gate()
        for _ in range(3):
            gate.enter(6, 4, 0)
        with self.assertRaises(RuntimeError):
            gate.enter(6, 4, 0)
        gate.enter(-3, 4, 0)
        gate.leave(6)
        with self.assertRaises(RuntimeError):
            gate.enter(5, 4, 0)  # A daydream waits while the host is being heard.
        gate.enter(2, 4, 0)  # Work that already runs goes on.
        self.assertEqual((gate.busy, gate.urgent, gate.line), (4, 1, []))
        with self.assertRaises(RuntimeError):
            gate.enter(-3, 4, 0)
        gate.leave(-3)
        with self.assertRaises(RuntimeError):
            gate.enter(6, 4, 0)
        for _ in range(3):
            gate.leave(6)
        self.assertEqual((gate.busy, gate.urgent, gate.line), (0, 0, []))

    def test_aggregate_timings_and_token_counts(self):
        rows = [(1, 10, 200, .25, .75), (2, 12, 210, 0, 2)]
        self.assertEqual(inference._latency(rows),
                         dict(samples=2, promptTokens=410, outputTokens=22, meanQueueMs=125,
                              meanModelMs=1375, p50Ms=1000, p95Ms=2000))
        self.assertEqual(inference._latency([]), {"samples": 0})

    def test_retired_backend_never_receives_a_waiting_prompt(self):
        class Retire(inference._Gate):
            def enter(self, *args):
                super().enter(*args)
                inference._server = None
        with patch.object(inference, "_server") as server, patch.object(inference, "_gate", Retire()):
            server.slots = 4
            with self.assertRaisesRegex(RuntimeError, "while this turn was waiting"):
                inference.decide([dict(role="user", content="synthetic")], {}, rank=0)
            server.request.assert_not_called()
            self.assertEqual((inference._gate.busy, inference._gate.urgent), (0, 0))


if __name__ == "__main__":
    unittest.main()
