"""The SQL instructions reach a resident when they help, stay away otherwise, and refuse wrong commands early."""
import json
import sqlite3
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import act
import ability_computer
import knowledge
import resident
from linux import indicator
from resident_help import help_for

with patch.dict(sys.modules, inference=SimpleNamespace()):
    import life

AWAY = dict(people=["You", "Nia"], contactPeers=["Nia"], small=["apple"], rides=[], places=["fabricator", "computer"], stations=[{"id": "printer", "near": False}])
NEAR = {**AWAY, "stations": [{"id": "printer", "near": True, "state": "Filament 120+120, reserve 720. Tray empty. Queue empty."}]}


def operate(**fields):
    return dict(do="operate", what="printer", **fields)


HANDY = dict(agency=2, targetsByActivity={"snack": ["apple", "orange"]}, holding="apple", food=True, phone=True, labels=["sign 1"], usable=["lever 1", "drink from fountain t1", "water bed 1 from fountain t1"])
DESK = {"run", "build it", "save it", "open app", "put it on the chip", "open a file", "edit lines", "replace", "test", "undo", "key", "mouse", "display", "leave", "linux", "egg"}


def form(step):
    """Which answer form this row of the catalogue belongs to."""
    if "ops" in step:
        return "code"
    return "cook" if "put" in step else "step" if "next" in step else "code" if step.get("do") in DESK else "act"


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

    def test_every_row_has_an_owner(self):
        data = knowledge.dump()
        owners = {row["id"] for table in ("machine", "topic") for row in data[table]}
        self.assertEqual(len(owners), len(data["machine"]) + len(data["topic"]))
        for table, column in (("alias", "machine"), ("fault", "machine"), ("prerequisite", "subject"), ("procedure", "subject")):
            self.assertLessEqual({row[column] for row in data[table]}, owners, table)

    def test_lookup_finds_the_subject(self):
        for text, first in (("Leo, print four bricks", "printer"), ("go to the workshop", "workshop"), ("Bau eine Maschine", "workshop"),
                            ("build a machine with a battery", "workshop"), ("is there brick in the chest", "chest"),
                            ("electric current", "workshop"), ("give me the apple", "hands"),
                            ("Leo, design a case", "openscad"), ("OpenSCAD", "openscad"),
                            ("design a printable part", "openscad"), ("simulate the circuit", "ngspice"),
                            ("ngspice", "ngspice"), ("circuit simulation", "ngspice"), ("KiCad", "kicad")):
            found = knowledge.lookup(text)
            self.assertEqual(found[0]["id"], first, text)
            self.assertEqual(found[0].keys(), {"id", "kind", "purpose", "score"})
        for text in ("", None, "the", "print('hi')", 'dance "with" me AND NOT', "*:^(-"):
            self.assertEqual(knowledge.lookup(text), [], text)
        both = "print a battery"
        self.assertEqual({r["id"] for r in knowledge.lookup(both)}, {"printer", "workshop"})
        self.assertEqual(knowledge.lookup(both, here=("printer",))[0]["id"], "printer")
        self.assertEqual(knowledge.lookup(both, here=("workshop",))[0]["id"], "workshop")
        self.assertEqual(len(knowledge.lookup(both, limit=1)), 1)

    def test_prerequisites_and_procedure_are_ordered_and_can_be_said(self):
        self.assertEqual([json.loads(r["step"])["sheet"].split()[0] for r in knowledge.procedure("workshop")],
                         ["new", "add", "test", "save", "build", "set"])
        self.assertEqual(knowledge.prerequisites("workshop")[0].keys(), {"needs", "get"})
        self.assertEqual((knowledge.prerequisites("oven"), knowledge.procedure("oven")), ([], []))
        c = {**NEAR, **HANDY}
        said = [r["get"] for s in ("printer", "workshop", "ngspice", "openscad", "kicad") for r in knowledge.prerequisites(s)]
        said += [r["step"] for r in knowledge.dump()["procedure"]] + [r["example"] for r in knowledge.dump()["topic"]]
        for step in map(json.loads, said):
            if "sheet" not in step and form(step) == "act":
                self.assertTrue(resident._fits(step, act.steps_schema(c)), step)
                act._check_references(c, [step])

    def test_a_topic_is_told_when_named_open_or_refused(self):
        self.assertIn('"activity":"computer"', knowledge.guide({"text": "Go to the workshop"}))
        self.assertEqual(knowledge.guide({"text": "Go to the workshop", "available": ["draw"]}), "", "no computer free")
        self.assertEqual(knowledge.guide({"text": "Fix that machine, then look in the chest"}), "", "only its work is mentioned")
        desk = {"app": "workshop", "text": "Go to the workshop", "workshop": {"rev": 0, "kind": ""}}
        self.assertIn('Example {"sheet":"new assembly', knowledge.guide(desk))
        self.assertEqual(knowledge.guide({**desk, "app": "code"}), "")
        self.assertEqual(knowledge.guide({**desk, "help": "workshop parts"}), "")
        drawn = {**desk, "workshop": {"rev": 3, "kind": "assembly"}}
        self.assertEqual(knowledge.guide(drawn), "")
        for says, move in (("Line 1 (build): Save this revision before building.", '{"sheet":"save"}'),
                           ("Line 4 (test): Test stopped build. Place connections before test.\nlp.in has no signal wire.", "revise; + LINE")):
            told = knowledge.guide({**drawn, "done": ["Workshop error: " + says]})
            self.assertTrue(told.startswith("After that refusal: "), told)
            self.assertIn(move, told)
            self.assertEqual(told.count("\n"), 0)
            self.assertEqual(knowledge.guide({**drawn, "done": ["Workshop error: " + says, "Saved a1"]}), "")
        away = "- at the computer “workshop”: did not work out. The printer is occupied. Check its queue and tray."
        self.assertIn('"op":"take"', knowledge.guide({"done": [away]}))
        self.assertIn('"do":"put on"', knowledge.guide({"done": ["- take apple: did not work. Both hands are occupied. Choose what to put down"]}))
        self.assertEqual(knowledge.guide({"done": ["- said: “Both hands are occupied”"]}), "")

    def test_the_budgets_hold_in_the_worst_case(self):
        long = {**NEAR, "text": "workshop printer", "stations": [{"id": "printer", "near": True, "state": "x" * 2000}]}
        refusals = [""] + ["Cannot " + r["says"] for r in knowledge.dump()["fault"]]
        refusals += ["Workshop error: " + r["says"] for t in ("fault", "prerequisite", "procedure") for r in knowledge.dump()[t] if r["says"]]
        for small, most in ((False, 850), (True, 520)):
            for refusal in refusals:
                text = knowledge.guide({**long, "done": [refusal]}, small)
                self.assertLessEqual(len(text), 1400, refusal)
                alone = knowledge.guide({**long, "text": "", "done": [refusal]}, small)
                extra = "\n" + alone.splitlines()[-1] if refusal.startswith("Workshop") else ""  # One line of another subject.
                self.assertLessEqual(len(alone) - len(extra), most, refusal)
                self.assertIn("How to use the printer", alone)
                self.assertLessEqual(text.count("After that refusal"), 1)
            for c in ({"text": "workshop"}, {"workshop": {"kind": ""}}):
                self.assertTrue(0 < len(knowledge.guide(c, small)) <= most)

    def test_help_gives_the_workshop_manual(self):
        for c in (AWAY, {**AWAY, "workshop": {"rev": 0}}):
            text = help_for(c, "workshop")
            for row in knowledge.procedure("workshop"):
                self.assertIn(row["step"], text)


class Engineering(unittest.TestCase):
    def test_the_order_gets_a_desk_then_the_desk_gets_the_command(self):
        for words, tool in (("simulate the circuit", "ngspice"), ("design a case", "openscad"), ("KiCad", "kicad")):
            row, = knowledge.rows("select * from topic where id = ?", tool)
            for small, limit in ((False, 850), (True, 520)):
                foot = knowledge.guide({"text": words}, small)
                self.assertIn('"screen":"linux"', foot)
                self.assertLessEqual(len(foot), limit)
                desk = dict(task=words, linux=dict(input="linux", state="on"))
                told = knowledge.guide(desk, small)
                self.assertIn(row["example"], told)
                self.assertLessEqual(len(told), limit)
                self.assertNotIn('"do":"start"', told)
                self.assertEqual(knowledge.guide(dict(desk, help=words), small), "")
            self.assertEqual(knowledge.guide({"text": words, "available": ["draw"]}), "")
            for request in (tool, words):
                full = help_for(NEAR, request)
                self.assertIn(row["basics"], full)
                for step in knowledge.procedure(tool):
                    self.assertIn(step["step"], full)
        for words in ("print four bricks", "read an egg file", "build a lamp in the workshop", "start Linux", "in case it rains"):
            for facts in ({"text": words}, {"task": words, "linux": {"input": "linux"}}):
                self.assertNotRegex(knowledge.guide(facts), r"(?i)ngspice|openscad|kicad|freecad|indicator\.py|case\.stl")
        both = knowledge.guide(dict(task="Simulate the circuit and design a case", linux=dict(input="linux")))
        self.assertIn("indicator.py solve", both)
        self.assertIn("openscad -o", both)
        self.assertLessEqual(len(both), 1400)

    def test_both_procedures_fit_the_actual_desk_answers_on_each_screen(self):
        for name, tool in (("Leo", "ngspice"), ("Nia", "openscad"), ("Nia", "kicad")):
            screen, app, seated = "linux", "home", True
            for row in knowledge.procedure(tool):
                step = json.loads(row["step"])
                if form(step) != "code" and "sheet" not in step:
                    continue  # On-foot forms are checked against act.steps_schema above.
                facts = dict(name=name, agency=2, task=tool, attention={}, app=app, computer=dict(seated=seated))
                if seated:
                    facts["linux"] = dict(input=screen, pc=name.lower(), installed=True, state="on")
                if app == "workshop":
                    facts["workshop"] = dict(rev=1, kind="assembly", summary="Indicator")

                def decide(messages, schema, **options):
                    self.assertTrue(resident._fits(step, schema), (screen, step))
                    return step.copy()

                with patch.object(life, "inference", SimpleNamespace(room=lambda: 48000, decide=decide)):
                    result = life.think("code", facts)
                if "sheet" in step:
                    self.assertEqual(result["workshop"]["ops"][0]["text"], step["sheet"])
                    seated = not step["sheet"].endswith("build")
                elif "ops" in step:
                    self.assertEqual(result["workshop"]["ops"], step["ops"])
                    seated = True
                elif step["do"] == "linux":
                    self.assertEqual([s["op"] for s in result["steps"]], [s["op"] for s in step["steps"]])
                    screen = "linux"
                elif step["do"] == "egg":
                    screen, app = "egg", "home"
                elif step["do"] == "open app":
                    app = step["name"]

    def test_linux_refusals_give_only_a_catalogue_fix(self):
        def guide(text):
            return knowledge.guide({"linux": {"input": "linux", "text": text}})

        for row in knowledge.rows("select * from fault where machine in ('ngspice','openscad')"):
            receipt = "Step 2 failed. " + row["says"] + " · private text"
            self.assertEqual(guide(receipt), "After that refusal: " + row["remedy"])
            self.assertEqual(guide("Terminal exit code 0\n" + row["says"]), "")
        error, = ability_computer.parse_steps("bring world/case.stl place printer size 0.2")
        self.assertIn("bring world/case.stl place printer", guide("Step 1 failed. " + error["why"]))
        failed = "Terminal exit code 1\n" + indicator.solve("led.cir", 0, self.fail)["error"]
        self.assertIn("--r 220", guide(failed))
        self.assertEqual(guide(failed + "\nTerminal exit code 0\nOK"), "")
        ordinary = "Workshop error: Hand 2.5 m away from t3.motor. Touch within 0.16 m or hold the device."
        self.assertEqual(knowledge.guide({"done": [ordinary]}), "")


# ---------- OPUS rows ----------
class Opus(unittest.TestCase):
    def test_every_row_can_be_said_in_the_form_of_its_turn(self):
        """Examples, steps and the JSON inside a remedy, against the grammar the model answers in."""
        import json
        import re
        data = knowledge.dump()
        texts = [(r["id"], r["example"]) for r in data["topic"]] + [(r["subject"], r["step"]) for r in data["procedure"]]
        texts += [(r["subject"], r["get"]) for r in data["prerequisite"]]
        texts += [(r["machine"], m) for r in data["fault"] for m in re.findall(r'\{"[^}]*\}', r["remedy"])]
        c = {**NEAR, **HANDY, "small": ["apple", "orange", "phone1"], "places": ["fabricator", "computer", "table"], "cast": ["Nia"]}
        turns = {"act": c, "code": dict(name="Leo", program="print(1)", files=["sum"], chips=["chip 1"], computer={}),
                 "cook": dict(pantry=["potato", "carrot", "water", "salt"]),
                 "step": dict(options=[json.loads(t)["next"] for _, t in texts if '"next"' in t])}
        seen = set()
        for subject, text in texts:
            step = json.loads(text)
            kind = form(step)
            if "sheet" in step or subject not in OPUS:
                continue
            seen.add(kind)
            fields = resident._request(kind, turns[kind])[2] if kind != "act" else None
            rule = act.steps_schema(c) if kind == "act" else {"type": "object", "properties": fields}
            self.assertTrue(resident._fits(step, rule), (subject, text))
        self.assertEqual({"act", "code", "cook", "step"}, seen)

    def test_each_topic_is_short_called_by_name_and_stays_out_of_other_orders(self):
        for id in OPUS:
            for small, most in ((False, 850), (True, 520)):
                text = knowledge.guide({"text": f"Leo, please use the {id} now."}, small)
                self.assertIn(f"About the {id}: ", text)
                self.assertLessEqual(len(text), 1400)
                self.assertTrue(all(len(block) <= most for block in ("\n" + text).split("\nAbout the ")), id)
            self.assertEqual(knowledge.lookup(id)[0]["id"], id)
        for text in ("Write a program that counts to ten", "Call me when the letter is on the table", "Close the door", "Give me your message"):
            self.assertEqual(knowledge.guide({"text": text}), "", text)
        self.assertEqual(knowledge.guide({"text": "Use the computer", "available": ["draw"]}), "", "no desk free")

    def test_the_limits_of_the_answer_form_are_the_ones_told(self):
        c = {**NEAR, **HANDY}
        for id, most, step in (("phone", 560, lambda t: {"do": "phone", "command": t}), ("notebook", 220, lambda t: {"do": "write", "text": t})):
            self.assertIn(f"{most} characters", knowledge.manual(id))
            for count in (most, most + 1):
                self.assertEqual(resident._fits(step("x" * count), act.steps_schema(c)), count == most, (id, count))

    def test_a_refusal_brings_the_way_out_of_its_own_topic(self):
        for row in knowledge.dump()["fault"]:
            if row["machine"] in OPUS:
                told = knowledge.guide({"done": ["- phone: did not work. " + row["says"] + ". Check the current targets"]})
                self.assertEqual(told, "After that refusal: " + row["remedy"], row["says"])
                self.assertLessEqual(len(told), 240)


OPUS = ("cooking", "eating", "garden", "egg computer", "egg python", "desk files", "spreadsheet", "calculator", "calendar", "phone", "phone call", "phone world",
        "notebook", "signs", "gadgets")

if __name__ == "__main__":
    unittest.main()
