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
    def test_move_manual_gives_current_joint_ranges(self):
        for text in ("torsoYaw -35..35", "Shoulder -50..170", "Wrist -70..70", "Thumb 0..90", "Knee 0..145"):
            with self.subTest(text=text):
                self.assertIn(text, hands.DANCE)

    def test_plain_note_survives_speech_without_a_slot_number(self):
        for row in [dict(say="Twice a day is generous.",note="Terrace drying interrupted by rain"),
                    dict(say="The blue is new.",pause=30,note="Sitting in ocean blue before turning it back.")]:
            turn = self.ask("line", [row])
            self.assertEqual(turn["say"], row["say"])
            self.assertEqual(turn["edits"], [{"note":row["note"]}])
        self.assertEqual(self.ask("choose",[dict(note="Try drawing tomorrow.")])["mode"],"attend")
        old=self.ask("choose",[dict(mind="remember Try drawing tomorrow.")])
        self.assertEqual(old["mode"],"attend")
        self.assertEqual(old["edits"],[dict(note="Try drawing tomorrow.")])

    def test_names_and_ids_are_the_same_visible_machine(self):
        scene = dict(places=["Kite"], objects=[dict(id="t1",name="Kite",label="Kite")],
                     controls=[dict(thing="t1",name="Kite",part="switch",kind="lever")])
        for label in ("Kite", "Kite (t1)", "t1"):
            row = dict(steps=[dict(do="control",thing=label,part="switch",value=1),
                              dict(do="look",at=label)],then="finished")
            actions = self.ask("act", [row], **scene)["steps"]
            self.assertEqual(actions[0]["thing"], "t1")
            self.assertEqual(actions[1]["at"], "Kite")
        self.assertIn("Kite (t1)", act.scene(scene))
        focus = dict(targets=[dict(id="thing:t1",label="Kite")])
        for alias in ("Kite", "t1", "Kite (t1)"):
            r=self.ask("act",[dict(focus=alias,then="stop",steps=[])],attention=focus,**scene)
            self.assertIn(dict(focus="thing:t1"),r["edits"])
        scene["objects"].append(dict(id="t2",name="Kite",label="Kite t2"))
        self.assertNotIn("Kite",act._names_for(scene,"t1"))
        with self.assertRaises(act.UnresolvedReference):
            act._resolve(scene,"look","at","t3",["Kite"])

    def test_bad_closing_is_retried_once_and_does_not_undo_work(self):
        bad = dict(then="finished", steps=[dict(do="look",at="missing")])
        good = dict(then="finished", steps=[])
        c = dict(stepSucceeded=True,done=["The lamps are on."])
        self.assertEqual(self.ask("act", [bad,good], **c)["then"],"finished")
        self.assertEqual(self.ask("act", [bad,bad], **c),dict(closeFromRecord=True,steps=[]))
        self.assertEqual(self.brain.call_count,2)
        with self.assertRaises(ValueError):
            self.ask("act",[bad,bad],stepSucceeded=False,done=["No lever here."])

    def test_floor_and_catch_are_available_only_with_the_right_body(self):
        steps = [dict(do="catch",what="football"),dict(do="lie down")]
        self.assertEqual(self.ask("act",[dict(steps=steps,then="finished")],small=["football"])["steps"],steps)
        self.assertNotIn('"catch"',__import__("json").dumps(act.steps_schema(dict(full=True,small=["football"]))))

    def test_line_does_not_require_an_exit_decision(self):
        for raw in (dict(say="Still raining?"), dict(focus=""), dict(say="")):
            result = self.ask("line", [raw], members=["Leo","Nia"])
            self.assertNotIn("mode", result)
            self.assertEqual(result["say"], raw.get("say",""))
        self.assertEqual(self.ask("line", [dict(then="leave")])["then"], "finished")
        self.assertEqual(self.ask("line", [dict(say="Go on.", then="listen")])["then"], "keep talking")
        for mode in ("pass","decline"):
            self.assertEqual(self.ask("line", [dict(mind=mode)])["mode"], mode)
        reply = self.ask("line",[dict(say="On what grounds?",wait="pass",pause=6,note="1 The terrace")])
        self.assertEqual((reply["mode"],reply["say"],reply["pause"]),("pass","On what grounds?",6))
        self.assertEqual(self.ask("line",[dict(say="Are you there?",wait="")])["say"],"Are you there?")
        self.assertEqual(self.ask("line",[dict(say="Wait.",wait="10")])["seconds"],10)

    def ask(self, kind, replies, **data):
        context = dict(name="Leo", agency=2, source="self", explicitPause=True, options=["own steps", "nothing"],
                       people=["Nia"], activityNames={"rest": "nothing"}, **data)
        with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", side_effect=replies) as brain:
            self.brain = brain
            return life.think(kind, context)

    def test_voluntary_options_reach_the_model_and_respect_targets(self):
        labels = dict(computer="computer (programs, games and machine workshop)", talk="talk",
                      wander="look around", highfive="offer a high five", stretch="stretch", rest="nothing")
        context = dict(name="Leo", agency=2, source="self", explicitPause=True, people=["Nia"],
                       activityNames=labels, options=list(labels.values()), available=list(labels),
                       targetsByActivity={"wander":["garden", "stage"], "computer":["leo computer"]})
        for answer in [dict(do="look around", target="stage"), dict(do="offer a high five", **{"with":"Nia"}),
                       dict(do=labels["computer"], target="leo computer", screen="egg"), dict(do="nothing", minutes=0)]:
            with patch.object(inference, "room", return_value=16000), patch.object(inference, "decide", return_value=answer.copy()) as brain:
                result = life.think("choose", context.copy())
            self.assertEqual({k:result[k] for k in answer}, answer)
            messages, schema = brain.call_args.args
            self.assertIn("look around", str(messages))
            self.assertIn("If you have no plans", str(messages))
            self.assertNotIn("Start computer with screen", str(messages))
            self.assertNotIn("Choose computer with screen", str(messages))
            self.assertFalse(resident._fits(dict(do="look around", target="leo computer"), schema))
        recent = act.free_time({**context, "recentActivities":["stretch", "talk", "look around"]})
        self.assertIn("Recent activities", recent)
        self.assertNotIn("If you have no plans", recent)
        self.assertNotIn("If you have no plans", act.free_time({**context, "plan":"return to the desk"}))
        self.assertNotIn("If you have no plans", act.free_time({**context, "options":[labels["computer"]]}))
        self.assertNotIn("invite someone", recent)
        self.assertNotIn("listed spot", recent)
        self.assertNotIn("invite someone", act.free_time({**context, "people":[]}))
        together = {**context, "options":["music", "basketball"], "sharedActivities":["music", "football"]}
        self.assertIn("only for music.", act.free_time(together))
        self.assertNotIn("football", act.free_time(together))
        self.assertNotIn("invite someone", act.free_time({**together, "private":True}))

    def test_pause_requires_a_real_decision_in_both_forms(self):
        r = self.ask("choose", [{"say": "Watch this.", "do": "nothing"}, {"do": "nothing", "minutes": 0}])
        self.assertEqual(r["minutes"], 0)
        self.assertEqual(self.brain.call_count, 2)
        schema = self.brain.call_args.args[1]
        self.assertFalse(resident._fits(dict(do="nothing"), schema))
        for choice in [dict(do="nothing", minutes=30), dict(do="own steps"), dict(wait="pass")]:
            self.assertTrue(resident._fits(choice, schema))
        self.assertTrue(resident._fits(dict(do="nothing", minutes=3, target="bench"),
                        act.choice_schema(dict(agency=2, explicitPause=True, targetsByActivity={"nothing":["bench"]}),
                                          {**schema["properties"], "target":act.one(["bench"])})))
        start = dict(do="start", activity="rest awake")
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
        self.assertRegex(prompt, r"No romance[^.]*emoji, hashtags or stage directions\.")
        self.assertNotIn("brands", prompt)
        self.assertNotIn("copying", prompt)
        for kind, item in [("stroke","character"), ("phrase","song")]:
            self.ask(kind, [dict(then="finished")])
            self.assertIn("instead of copying an existing " + item, str(self.brain.call_args.args[0]))

    def test_floor_choices_match_group_size(self):
        for others in (["Nia"], ["Nia","Mia"]):
            group = len(others)>1
            raw = dict(then="listen", **(dict(listen=0, cutIn=True) if group else dict(pause=25)))
            result = self.ask("line", [raw], members=["Leo", *others])
            self.assertTrue({**raw, "then": "keep talking"}.items() <= result.items())
            prompt, schema = self.brain.call_args.args[:2]
            self.assertIn("takes only you out" if group else "ends the talk for both", str(prompt))
            self.assertEqual("pause" in schema["properties"], not group)
            self.assertEqual("listen" in schema["properties"], group)

    def test_prompt_inventory_and_focus_round_trip(self):
        from lab.mind_prompts import prompts
        inventory = prompts()
        self.assertEqual(set(inventory), set(resident.KINDS + act.INTERNAL))
        for kind, body in inventory.items():
            self.assertEqual(body.count("Use one compact JSON object with the offered fields."), 1, kind)
            self.assertNotRegex(body, r"thought:report:|Interruption |Focus: none|thing:place:game table game table", kind)
            self.assertLessEqual(body.count("One post stands."), 1, kind)
            self.assertLessEqual(body.count("It began to rain."), 1, kind)
        self.assertEqual(inventory["line"].count("It began to rain."), 1)
        self.assertNotIn("thing:", inventory["line"])
        self.assertEqual(inventory["choose"].count("thing:place:game table"), 1)
        choose = inventory["choose"]
        self.assertLess(choose.index("MEMORY PAGE"), choose.index("Your time."))
        self.assertLess(choose.index("Your time."), choose.index("RIGHT NOW"))
        self.assertGreater(inventory["act"].index("One post stands."), inventory["act"].index("RIGHT NOW"))
        self.assertNotIn("What you want over a longer time: blue", inventory["play"])
        key = "thought:report:abc-xyz"
        att = dict(targets=[dict(id=key, label="World report 0s ago")],
                   interrupts=[dict(id=key, at=100, text="It began to rain.")])
        result = self.ask("line", [dict(focus="source 1", then="listen")], attention=att, considered=True)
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
