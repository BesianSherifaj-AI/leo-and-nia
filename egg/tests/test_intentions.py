"""Prompt boundaries. These fixtures never query a model."""
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import act
import hands
import inference
import life
import resident


class IntentTest(unittest.TestCase):
    def ask(self, kind, replies, **data):
        context = dict(name="Leo", agency=2, source="self", explicitPause=True, options=["own steps", "nothing"],
                       people=["Nia"], activityNames={"rest": "nothing"}, **data)
        with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", side_effect=replies) as brain:
            self.brain = brain
            return life.think(kind, context)

    def test_pause_requires_a_real_decision_in_both_forms(self):
        r = self.ask("choose", [{"say": "Watch this.", "do": "nothing"}, {"do": "nothing", "minutes": 0}])
        self.assertEqual(r["minutes"], 0)
        self.assertEqual(self.brain.call_count, 2)
        schema = self.brain.call_args.args[1]
        self.assertFalse(resident._fits(dict(do="nothing"), schema))
        for choice in [dict(do="nothing", minutes=30), dict(do="own steps"), dict(mind="pass")]:
            self.assertTrue(resident._fits(choice, schema))
        self.assertTrue(resident._fits(dict(do="nothing", minutes=3, target="bench"),
                        act.choice_schema(dict(agency=2, explicitPause=True, targetsByActivity={"nothing":["bench"]}),
                                          {**schema["properties"], "target":act.one(["bench"])})))
        start = dict(do="start", activity="rest")
        self.assertFalse(resident._fits(start, act.steps_schema(dict(explicitPause=True))))
        self.assertTrue(resident._fits(dict(start, minutes=3), act.steps_schema(dict(explicitPause=True))))

    def test_finished_needs_steps_or_evidence_and_own_plan_survives(self):
        empty = dict(steps=[], then="finished")
        r = self.ask("act", [dict(empty, say="Flipping it."), dict(empty, verified="machine 1")],
                     task="Check the lamps", machines=["Both lamps read lit."], record="Since you said this, body results: none.")
        self.assertEqual(r["verified"], "Both lamps read lit.")
        self.assertEqual(self.brain.call_count, 2)
        self.assertIn("body results: none", str(self.brain.call_args))
        self.assertEqual(self.ask("act", [empty], done=["Both lamps lit."])["then"], "finished")
        for intent in ("Check the roof tomorrow", ""):
            self.assertEqual(self.ask("choose", [dict(do="own steps", nextStep=intent)])["nextStep"], intent)
        self.assertNotIn("nextStep", self.ask("choose", [dict(mind="pass")]))

    def test_unverified_claim_and_failed_step_do_not_supply_a_reading(self):
        false = dict(steps=[], then="finished", verified="The lamps are lit.")
        answer = self.ask("act", [false, dict(steps=[], then="stop")], done=["lever was unreachable"],
                          stepSucceeded=False, machines=["lamp dark"], book=["I remember a lit lamp."])
        self.assertEqual(answer["then"], "stop")
        self.assertEqual(self.brain.call_count, 2)
        self.assertEqual(self.brain.call_args.args[1]["properties"]["verified"]["enum"], ["machine 1"])

    def test_one_explanation_then_their_word_stands_without_a_fake_receipt(self):
        for extra in ({}, {"verified":"made up"}):
            close = dict(then="finished", steps=[], **extra)
            result = self.ask("act", [close, close], task="Inspect", machines=["lamp dark"], _explained=True)
            self.assertEqual(self.brain.call_count, 2)
            self.assertIn("confirm finished", str(self.brain.call_args.args[0]))
            self.assertTrue(result["unmeasured"])
            self.assertNotIn("verified", result)
        self.assertEqual(self.ask("act", [dict(then="stop", steps=[])])["then"], "stop")
        self.assertEqual(self.brain.call_count, 1)
        with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide",
                  return_value=dict(then="stop", steps=[])) as brain:
            answer = life.think("act",dict(name="Leo",agency=2,source="host",must=True,explicitPause=True))
        self.assertEqual(answer["then"],"stop")
        self.assertEqual(brain.call_count,1)

    def test_general_speech_and_editor_specific_originality(self):
        line = "Did Einstein ever visit Albania?"
        self.assertEqual(self.ask("line", [dict(say=line)])["say"], line)
        prompt = str(self.brain.call_args.args[0])
        self.assertIn("No romance, emoji, hashtags or stage directions.", prompt)
        self.assertNotIn("brands", prompt)
        self.assertNotIn("copying", prompt)
        for kind, item in [("stroke","character"), ("phrase","song")]:
            self.ask(kind, [dict(then="finished")])
            self.assertIn("instead of copying an existing " + item, str(self.brain.call_args.args[0]))

    def test_floor_choices_match_group_size(self):
        for others in (["Nia"], ["Nia","Mia"]):
            group = len(others)>1
            raw = dict(then="keep talking", **(dict(listen=0, cutIn=True) if group else dict(pause=25)))
            result = self.ask("line", [raw], members=["Leo", *others])
            self.assertTrue(raw.items() <= result.items())
            prompt, schema = self.brain.call_args.args[:2]
            self.assertIn("leaves only you" if group else "ends the talk for both", str(prompt))
            self.assertEqual("pause" in schema["properties"], not group)
            self.assertEqual("listen" in schema["properties"], group)

    def test_prompt_inventory_and_focus_round_trip(self):
        from lab.mind_prompts import prompts
        inventory = prompts()
        self.assertEqual(set(inventory), set(resident.KINDS + act.INTERNAL))
        for kind, body in inventory.items():
            self.assertNotRegex(body, r"thought:report:|Interruption |Focus: none|thing:place:game table game table", kind)
            self.assertLessEqual(body.count("One post stands."), 1, kind)
            self.assertLessEqual(body.count("It began to rain."), 1, kind)
        self.assertEqual(inventory["line"].count("It began to rain."), 1)
        self.assertNotIn("thing:", inventory["line"])
        self.assertEqual(inventory["choose"].count("thing:place:game table"), 1)
        self.assertNotIn("What you want over a longer time: blue", inventory["play"])
        key = "thought:report:abc-xyz"
        att = dict(targets=[dict(id=key, label="World report 0s ago")],
                   interrupts=[dict(id=key, at=100, text="It began to rain.")])
        result = self.ask("line", [dict(focus="source 1", then="keep talking")], attention=att, considered=True)
        self.assertEqual(result["edits"], [{"focus":key}])
        self.assertNotIn(key, str(self.brain.call_args.args))

    def test_optional_editor_owns_fields_and_parser_without_loading_its_manual_in_choose(self):
        fields = dict(paths=hands.some(hands.words(50), 1, 2), then=hands.one(hands.THEN))
        editor = SimpleNamespace(MAIN=("paths",), NEED={"paths":[]}, SUMMARY="Vector drawing available.",
            request=lambda c: ("Vector manual", "Board state", dict(fields), {}),
            checked=lambda r: dict(r, strokes=r.pop("paths", [])))
        with patch.dict(hands.ADAPTERS, stroke=editor):
            self.ask("choose", [dict(do="own steps")])
            self.assertIn(editor.SUMMARY, str(self.brain.call_args.args[0]))
            self.assertNotIn("Vector manual", str(self.brain.call_args.args[0]))
            raw = dict(paths=["M2 3L4 5"], then="finished")
            result = self.ask("stroke", [raw], studio="board")
            self.assertEqual(result["strokes"], raw["paths"])
            self.assertTrue(resident._fits(raw, self.brain.call_args.args[1]))
            self.assertIn("Vector manual", str(self.brain.call_args.args[0]))

    def test_music_actions_do_not_require_tempo_and_legacy_notes_still_do(self):
        fields = dict(action=hands.one(["inspect"]), notes=hands.some(hands.words(40),0,24),
                      bpm=hands.number(50,170), then=hands.one(hands.THEN))
        editor = SimpleNamespace(request=lambda c: ("Studio", "Songbook", dict(fields), {}), checked=lambda r: r)
        with patch.dict(hands.ADAPTERS, phrase=editor):
            raw = dict(action="inspect", then="keep going")
            self.assertEqual(self.ask("phrase", [raw])["action"], "inspect")
            schema = self.brain.call_args.args[1]
            self.assertTrue(resident._fits(raw, schema))
            legacy = dict(notes=["rest 1"], then="finished")
            self.assertFalse(resident._fits(legacy, schema))
            self.assertTrue(resident._fits(dict(legacy, bpm=80), schema))

    def test_desktop_controls_need_no_dummy_program(self):
        fields = dict(do=hands.one(["run","open app","sit","take picture","leave"]),
                      name=hands.words(36), program=hands.words(6000))
        with patch.object(act,"request",return_value=("", "Desktop", fields, {})):
            self.ask("code", [dict(do="open app",name="files")])
        schema = self.brain.call_args.args[1]
        for command in ("open app","sit","take picture","leave"):
            self.assertTrue(resident._fits(dict(do=command), schema))
        self.assertFalse(resident._fits(dict(do="run"), schema))

    def test_drawing_keeps_both_images_on_correction_and_neither_with_eyes_closed(self):
        done = dict(then="finished")
        pictures = dict(image="sheet", reference="study")
        self.ask("stroke", [dict(then="invalid"), done], **pictures)
        for call in self.brain.call_args_list:
            content = call.args[0][-1]["content"]
            self.assertEqual([p["image_url"]["url"] for p in content if p["type"]=="image_url"], ["sheet","study"])
        self.ask("stroke", [done], vision=False, **pictures)
        self.assertIsInstance(self.brain.call_args.args[0][-1]["content"], str)

if __name__ == "__main__":
    unittest.main()
