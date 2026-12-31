"""The SQL instructions reach a resident when they help, stay away otherwise, and refuse wrong commands early."""
import sqlite3
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import act
import knowledge
import resident
from resident_help import help_for

AWAY = dict(people=["You"], small=["apple"], rides=[], places=["fabricator", "computer"], stations=[{"id": "printer", "near": False}])
NEAR = {**AWAY, "stations": [{"id": "printer", "near": True, "state": "Filament 120+120, reserve 720. Tray empty. Queue empty."}]}


def operate(**fields):
    return dict(do="operate", what="printer", **fields)


class Knowledge(unittest.TestCase):
    def test_the_database_is_sound_and_read_only(self):
        self.assertEqual(knowledge.rows("pragma foreign_key_check"), [])
        with self.assertRaises(sqlite3.OperationalError):
            knowledge.rows("delete from machine")
        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(len(set(pool.map(lambda _: knowledge.manual("printer"), range(64)))), 1)

    def test_the_guide_comes_only_when_it_helps(self):
        self.assertEqual(knowledge.guide(AWAY), "")
        self.assertEqual(knowledge.guide({**AWAY, "text": "Write print('hi') in Python"}), "")
        self.assertEqual(knowledge.guide({"text": "print four bricks"}), "", "no printer in this scene")
        self.assertEqual(knowledge.guide({**NEAR, "riding": True}), "")
        for text in ("Leo, print four bricks", "Go to the printer"):
            self.assertIn('"op":"print"', knowledge.guide({**AWAY, "text": text}))
        self.assertIn("Now: Filament 120+120", knowledge.guide(NEAR))

    def test_it_is_short(self):
        self.assertLess(len(knowledge.guide(NEAR)), 850)
        self.assertLess(len(knowledge.guide(NEAR, small=True)), 520)

    def test_a_refusal_brings_its_remedy(self):
        full = {**NEAR, "done": ["Cannot take it. Both hands are full."]}
        self.assertIn("Put something down first", knowledge.guide(full))
        self.assertNotIn("After that refusal", knowledge.guide({**full, "done": full["done"] + ["Took 4 brick"]}))

    def test_the_prompt_carries_it_and_help_gives_the_manual(self):
        self.assertIn("How to use the printer", resident._evidence(NEAR, "act", []))
        self.assertNotIn("How to use the printer", resident._evidence(AWAY, "act", []))
        for key in ("printer", "fabricator", "operate", "thing:place:fabricator"):
            text = help_for(NEAR, key)
            for op in ("print", "take", "status", "refill", "pause", "resume", "cancel"):
                self.assertIn(f'"op":"{op}"', text, key)
        asked = resident._evidence({**NEAR, "help": "printer"}, "act", [])
        self.assertNotIn("How to use the printer", asked)

    def test_every_example_fits_the_answer_form(self):
        import json
        schema = act.steps_schema(NEAR)
        for row in knowledge.dump()["operation"]:
            step = json.loads(row["example"])
            self.assertTrue(resident._fits(step, schema), row["op"])
            act._check_references(NEAR, [step])

    def test_wrong_commands_are_refused_with_the_right_form(self):
        for step, words in ((operate(op="print"), "print needs name"), (operate(op="cancel"), "cancel needs id"),
                            (operate(op="cancel", id=1, name="brick"), "does not take name"),
                            (operate(op="print", name="brick", count=65), "count must be 1 to 64"),
                            (operate(op="melt"), "no operation melt")):
            with self.subTest(step=step), self.assertRaisesRegex(ValueError, words):
                act._check_references(NEAR, [step])

    def test_no_machine_no_step_and_the_plain_name_is_understood(self):
        self.assertNotIn("operate", str(act.steps_schema({**AWAY, "stations": []})))
        step = {"do": "go", "to": "printer"}
        act._check_references(AWAY, [step])
        self.assertEqual(step["to"], "fabricator")
        act._check_references(NEAR, [operate(op="take"), {"do": "give", "who": "You"}])


if __name__ == "__main__":
    unittest.main()
