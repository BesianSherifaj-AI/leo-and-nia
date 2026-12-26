"""The making language is strict, short and independent of an inference server."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import make


class Making(unittest.TestCase):
    def test_existing_code_turn_and_hand_control(self):
        c = {"image": "data:image/jpeg;base64,AA==", "work": {"rev": 8, "kind": "solid", "summary": "0.25 m"},
             "controls": [{"thing": "t2", "part": "stick", "kind": "joystick"}]}
        def ask(voice, content, schema, **options):
            self.assertEqual(content[0]["image_url"]["url"], c["image"])
            self.assertIn("0.25 m", content[1]["text"])
            return {"ops": [], "say": "hello"}
        r = make.turn(ask, lambda line: ("voice", line), c, "", "")
        self.assertEqual(r, {"do": "edit", "ops": [], "say": ("voice", "hello"), "rev": 8})
        self.assertEqual(make.controls({}), [])
        self.assertEqual(make.controls(c)[0]["properties"]["part"]["enum"], ["stick"])

    def test_no_action_or_voice_required(self):
        for op in ([], [{"op": "leave"}], [{"op": "refuse"}], [{"op": "nothing"}]):
            self.assertEqual(make.parse({"ops": op, "say": ""}, {"rev": 4}),
                             {"ops": op, "say": "", "rev": 4})
        self.assertIn("Silence", make.RULES)
        self.assertNotIn("motor", make.words_for({"kind": "solid"}))

    def test_strict_discriminators(self):
        def visit(spec):
            if "anyOf" in spec:
                for q in spec["anyOf"]:
                    visit(q)
            elif spec["type"] == "object":
                self.assertFalse(spec["additionalProperties"])
                self.assertEqual(set(spec["required"]), set(spec["properties"]))
                for q in spec["properties"].values():
                    visit(q)
            elif spec["type"] == "array":
                visit(spec["items"])
        for kind in ("", "solid", "assembly"):
            visit(make.fields({"kind": kind}))

    def test_checked_edits(self):
        ops = [{"op": "new", "kind": "solid", "name": "Sleeve"},
               {"op": "profile", "points": [[.1, 0], [.2, 0], [.2, .1], [.1, .1]]},
               {"op": "turn", "id": "ring", "angle": 360},
               {"op": "look", "mode": "four", "focus": ""}, {"op": "save", "name": "Sleeve"}]
        c = {"work": {"kind": "solid", "rev": 3, "summary": "Desk"}}
        self.assertEqual(make.parse({"ops": ops, "say": ""}, c)["ops"], ops)
        self.assertEqual(make.parse({"ops": ops, "say": ""}, c)["rev"], 3)
        self.assertIn("Desk", make.words_for(c))
        with self.assertRaises(ValueError):
            make.parse({"ops": ops, "say": ""}, {"kind": "assembly"})

    def test_cable_and_real_control(self):
        ops = [{"op": "add", "id": "u", "kind": "chip", "at": [0, 0, 0], "size": "small"},
               {"op": "connect", "links": [["b.plus", "u.plus"], ["b.minus", "u.minus"]]},
               {"op": "connect", "a": "u.out", "b": "a.in"},
               {"op": "program", "file": "my file", "text": "def tick():\n    write('out', 1)"},
               {"op": "transfer", "file": "my file", "via": "t2.cable", "target": "t2.u"}]
        for sequence in (ops, [{"op": "control", "thing": "t1", "part": "joy", "value": {"x": .25, "y": -1}}]):
            self.assertEqual(make.parse({"ops": sequence, "say": ""}, {"kind": "assembly"})["ops"], sequence)

    def test_invalid_input_cannot_be_repaired_into_an_action(self):
        invalid = [[{"op": "build", "by": "Leo"}], [{"op": "leave"}, {"op": "build"}],
                   [{"op": "test"}] * 7, [{"op": "turn", "angle": float("nan"), "id": "r"}],
                   [{"op": "move", "at": [True, 0, 0], "id": "r"}],
                   [{"op": "connect", "a": "plug"}], [{"op": "drive"}], None]
        for ops in invalid:
            with self.assertRaises(ValueError, msg=str(ops)):
                make.parse({"ops": ops, "say": ""}, {})
        with self.assertRaises(ValueError):
            make.parse({"ops": [], "say": "", "rev": 500}, {})


if __name__ == "__main__":
    unittest.main()
