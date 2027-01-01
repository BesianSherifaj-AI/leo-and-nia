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


HANDY = dict(agency=2, targetsByActivity={"snack": ["apple", "orange"]}, holding="apple", food=True, phone=True, labels=["sign 1"], usable=["lever 1", "drink from fountain t1", "water bed 1 from fountain t1", "nail 1", "hammer", "screw 1", "screwdriver"], places=[*NEAR["places"], "kitchen", "table", "pitch", "red goal", "wooden block", "nail 1", "screw 1"], clock=True, ball=True)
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

    def test_a_failed_press_picks_the_most_specific_advice_under_a_neutral_heading(self):
        failed = "- push Nia: did not work. "
        stop = "Leo should stop, accept the refusal and report it."
        for sentence, advice in (
                # Overlapping texts: the longest matching row wins.
                ("Contact missed (out of reach). The retry failed. Leo should stop and report it.",
                 "Stop and report that the arm was still out of reach."),
                ("Contact missed (out of reach). Leo should step closer to Nia’s right hand and try once with consent.",
                 "Step closer to the raised arm and try once with consent. If that fails, stop and report it."),
                ("Nia did not yield. The retry failed. Leo should stop and report it.", "Stop and report what happened."),
                ("Contact lost (moved apart). The retry failed. Leo should stop and report it.", "Stop and report what happened."),
                ("Nia did not yield. Nia gave no answer, and no answer is not consent. Leo may ask once more or report it.",
                 "Silence is no consent and no refusal. Ask once more, or report it. Press only after a yes."),
                ("Contact lost (moved apart). The press was interrupted, not refused. Leo may try once more with consent when both stand still.",
                 "Try once more when both stand still, asking again first, or report it."),
                # The sentences from before silence and breaks were told apart still find their rows.
                ("Nia did not yield.", "Accept the refusal and report that you had no consent. Do not push again."),
                ("Nia did not yield. " + stop, "Accept the refusal and report that you had no consent. Do not push again."),
                ("Nia withdrew.", "Accept the refusal and report it. Do not push again."),
                ("Nia declined contact. " + stop, "Accept the refusal and report it. Do not push again."),
                ("Leo pressed Nia’s right hand down. Contact lost (withdrawn).",
                 "Accept the refusal and report that contact stopped. Do not push again.")):
            with self.subTest(sentence=sentence):
                self.assertEqual(knowledge.after("pressing", failed + sentence), advice)
                for small in (False, True):
                    told = knowledge.guide({**AWAY, "done": [failed + sentence]}, small)
                    self.assertEqual(told, "After that result: " + advice)
                    self.assertLessEqual(len(told), knowledge.MACHINE[small])
        # Every pressing row is reachable under the neutral heading, and none is headed as a refusal.
        for row in knowledge.dump()["fault"]:
            if row["machine"] == "pressing":
                told = knowledge.guide({**AWAY, "done": [failed + "Nia " + row["says"]]})
                self.assertTrue(told.startswith("After that result: "), row["says"])
                self.assertNotIn("After that refusal", told)
        # A completed press or a later step brings no advice at all.
        self.assertEqual(knowledge.guide({**AWAY, "done": ["- push Nia: Leo pressed Nia’s right hand down. Contact kept (complete)."]}), "")
        self.assertEqual(knowledge.guide({**AWAY, "done": [failed + "Nia withdrew.", "- look at Nia: Looked at Nia"]}), "")

    def test_a_named_topic_and_a_machine_remedy_decide_what_a_failed_press_adds(self):
        failed = "- push Nia: did not work. Nia did not yield. Nia gave no answer, and no answer is not consent. Leo may ask once more or report it."
        advice = "After that result: Silence is no consent and no refusal. Ask once more, or report it. Press only after a yes."
        named = {**AWAY, "text": "Leo, press down on Nia's hand."}
        for small in (False, True):
            with self.subTest(small=small):
                # Named and not failed: the topic itself. Named and failed: the advice alone, not the instruction to press.
                self.assertIn("About the pressing:", knowledge.guide(named, small))
                self.assertEqual(knowledge.guide({**named, "done": [failed]}, small), advice)
                # At the printer a failed press keeps the printer's block and adds the press advice once.
                both = knowledge.guide({**NEAR, "done": [failed]}, small)
                self.assertIn("How to use the printer:", both)
                self.assertTrue(both.endswith("\n" + advice), both)
                self.assertNotIn("After that refusal", both)
                self.assertLessEqual(len(both), knowledge.TOTAL)
                # The printer's own refusal is still called one, and then no topic adds a second advice,
                # whatever the order names.
                full = {**NEAR, "text": named["text"], "done": ["Cannot take it. Both hands are full."]}
                machine = knowledge.guide(full, small)
                self.assertIn("After that refusal: ", machine)
                self.assertIn("Put something down first", machine)
                self.assertNotIn("After that result", machine)
                self.assertNotIn("About the pressing", machine)
                self.assertEqual(machine.count("After that re"), 1)
                # Without that refusal the named topic does come beside the printer, so the gate is what kept it out.
                self.assertIn("About the pressing:", knowledge.guide({**full, "done": []}, small))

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
        parked = {"rides": ["Tide electric"]}
        aboard = {"riding": True}
        scenes = {"ride": parked, "passenger": parked, "drive": aboard, "get off": aboard,
                  "animal": {"animals": ["Juniper"]},
                  "control": {"controls": [{"thing": "t1", "name": "lamp", "part": "sw", "kind": "switch"}]}}
        said = [r["get"] for s in ("printer", "workshop", "ngspice", "openscad", "kicad") for r in knowledge.prerequisites(s)]
        said += [r["step"] for r in knowledge.dump()["procedure"]] + [r["example"] for r in knowledge.dump()["topic"]]
        for step in map(json.loads, said):
            if "sheet" not in step and form(step) == "act":
                scene = c
                if step["do"] in scenes:
                    self.assertFalse(resident._fits(step, act.steps_schema(c)), step)
                    scene = {**c, **scenes[step["do"]]}
                self.assertTrue(resident._fits(step, act.steps_schema(scene)), step)
                act._check_references(scene, [step])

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
        c = {**NEAR, **HANDY, "small": ["apple", "orange", "phone1"], "places": ["fabricator", "computer", "table", "kitchen"], "cast": ["Nia"]}
        turns = {"act": c, "code": dict(name="Leo", program="print(1)", files=["sum"], chips=["chip 1"], computer={}),
                 "cook": dict(pantry=["potato", "carrot", "coffee", "water", "salt"]),
                 "step": dict(options=[json.loads(t)["next"] for _, t in texts if '"next"' in t])}
        seen = set()
        for subject, text in texts:
            step = json.loads(text)
            kind = form(step)
            if "sheet" in step or subject not in OPUS + EVERYDAY:
                continue
            seen.add(kind)
            fields = resident._request(kind, turns[kind])[2] if kind != "act" else None
            rule = act.steps_schema(c) if kind == "act" else {"type": "object", "properties": fields}
            self.assertTrue(resident._fits(step, rule), (subject, text))
            if subject in EVERYDAY:
                self.assertTrue(resident._fits(step, act.steps_schema(c, listed=True)), (subject, text))
                act._check_references(c, [step])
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
            if row["machine"] in OPUS + EVERYDAY:
                subject = row["machine"] if row["machine"] in EVERYDAY else "phone"
                told = knowledge.guide({"done": [f"- {subject}: did not work. " + row["says"] + ". Check the current targets"]})
                self.assertEqual(told, "After that refusal: " + row["remedy"], row["says"])
                self.assertLessEqual(len(told), 240)


OPUS = ("cooking", "eating", "garden", "pantry", "crops", "water fountain", "egg computer", "egg python", "desk files", "spreadsheet", "calculator", "calendar", "phone", "phone call", "phone world",
        "notebook", "signs", "gadgets")
EVERYDAY = ("go", "hands", "give", "drop", "sit", "stand", "look", "say", "follow", "wait", "jump", "turn", "walk")


class Everyday(unittest.TestCase):
    def test_orders_find_the_step_and_specific_phrases_give_short_guides(self):
        for subject in EVERYDAY:
            row, = knowledge.rows("select * from topic where id = ?", subject)
            verb = json.loads(row["example"])["do"]
            self.assertEqual(verb, "take" if subject == "hands" else subject)
            self.assertIn(row["example"], [r["step"] for r in knowledge.procedure(subject)])
            # The general word "give" still belongs to hands.
            self.assertEqual(knowledge.lookup(verb)[0]["id"], "hands" if verb == "give" else subject)
            names = knowledge.rows("select word from alias where machine = ? and names = 1", subject)
            self.assertTrue(names, subject)
            for name in names:
                words = name["word"]
                self.assertEqual(knowledge.lookup(words)[0]["id"], subject, words)
                for small, most in ((False, 850), (True, 520)):
                    guide = knowledge.guide({"text": words}, small)
                    self.assertIn(row["example"], guide, words)
                    self.assertLessEqual(len(guide), most, words)
        for text, subject in (("go to Nia", "go"), ("pick up the apple", "hands"), ("hand over the apple", "give"),
                              ("look at Nia", "look"), ("follow Nia", "follow"), ("turn left", "turn"),
                              ("go to the printer", "printer"), ("take a phone photo", "phone"),
                              ("look in the chest", "chest"), ("take from chest", "chest"),
                              ("take the print", "printer"), ("turn on the lever", "gadgets")):
            with self.subTest(text=text):
                self.assertEqual(knowledge.lookup(text)[0]["id"], subject)

    def test_limits_in_the_manual_match_the_step_fields(self):
        c = {**NEAR, **HANDY}
        forms = {r["properties"]["do"]["enum"][0]: r["properties"] for r in act.steps_schema(c)["anyOf"]}
        for verb, fields in (("go", ["height"]), ("jump", ["times"]), ("turn", ["degrees"]),
                             ("follow", ["seconds"]), ("wait", ["seconds"]), ("walk", ["forward", "right"])):
            for field in fields:
                rule = forms[verb][field]
                self.assertIn(f"{rule['minimum']} to {rule['maximum']}", knowledge.manual(verb))
                self.assertIn(field, knowledge.manual(verb))
        for verb in ("go", "jump"):
            for mode in forms[verb]["how"]["enum"]:
                self.assertIn(mode, knowledge.manual(verb))
        self.assertIn(f"{forms['say']['text']['maxLength']} characters", knowledge.manual("say"))
        self.assertNotIn("say", [r["properties"]["do"]["enum"][0] for r in act.steps_schema({**c, "muted": True})["anyOf"]])

if __name__ == "__main__":
    unittest.main()
