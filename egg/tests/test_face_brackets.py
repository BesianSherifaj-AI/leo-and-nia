"""Round 3 choices travel through the existing spoken-line protocol."""
from pathlib import Path
import json
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express


class FaceBrackets(unittest.TestCase):
    def cues(self, text):
        line = express.read("[" + text + "]")
        self.assertEqual(line, "")
        self.assertFalse(line.unknown, (text, line.unknown))
        self.assertFalse(line.tone, text)
        self.assertTrue(line.express, text)
        json.dumps(line.express, allow_nan=False)
        return line.express

    def moves(self, text):
        return {m["part"]: m["amount"] for cue in self.cues(text) for m in cue["moves"]}

    def test_only_explicit_choices(self):
        for text in ("Laugh at my surprise. I am angry!", "Save face smile. Share face smile.", "Fear, tears and pride."):
            line = express.read(text)
            self.assertEqual(str(line), text)
            self.assertFalse(line.express or line.tone)
        for text in ("do not laugh", "no smiling and laughing", "don't blush", "stop smiling", "not angry",
                     "never share face smile", "slowly change to mysterious", "mixed feelings", "telepathy",
                     "invented anger", "unknown genuine smile", "pretend to be surprised"):
            line = express.read("[" + text + "]")
            self.assertTrue(line.unknown, text)
            self.assertFalse(line.express or line.tone, text)
        self.assertEqual(self.cues("look at pride")[0]["moves"], [])

    def test_all_poses_expand_to_different_muscle_blends(self):
        names = ("genuine smile", "polite smile", "laugh", "sadness", "anger", "fear", "disgust", "surprise",
                 "pride", "shyness", "boredom", "tiredness", "concentration", "doubt", "relief")
        poses = {name: self.moves(name) for name in names}
        self.assertEqual(len({tuple(sorted(v.items())) for v in poses.values()}), len(names))
        for name, moves in poses.items():
            self.assertGreaterEqual(len(moves), 3)
            self.assertTrue(all(0 < abs(v) <= 16 if k in ("nod", "tilt") else 0 < v <= 1 for k, v in moves.items()))
            self.assertFalse((set(names) - {"laugh"}) & moves.keys())
        listed = re.search(r"Whole faces have names: ([^.]+)\.", express.RULES)[1].split(", ")
        self.assertGreaterEqual(len(listed), 15)
        for name in listed:  # a name in the rules is a promise
            self.assertTrue(self.moves(name), name)
        muscles = {"cheeks up", "lower lids up", "eye corners tightened", "mouth corners up"}
        self.assertTrue(muscles <= poses["genuine smile"].keys())
        self.assertEqual(muscles & poses["polite smile"].keys(), {"mouth corners up"})
        self.assertTrue({"laugh", "jaw open", "cheeks up"} <= poses["laugh"].keys())
        self.assertEqual(self.moves("looks surprised"), poses["surprise"])
        self.assertEqual(self.moves("bored"), poses["boredom"])

    def test_chin_and_brow_contrast_is_voluntary_and_keeps_gaze_free(self):
        self.assertGreater(self.moves("pride")["nod"], 8)
        self.assertLess(self.moves("shyness")["nod"], -10)
        self.assertEqual(self.moves("left shyness")["tilt"], -self.moves("right shyness")["tilt"])
        self.assertTrue({"left brow down", "right brow up", "right inner brow up"} <= self.moves("doubt").keys())
        self.assertTrue(all(key.startswith("left ") for key in self.moves("left doubt")))
        for name in ("pride", "shyness", "doubt"):
            self.assertFalse(self.cues(name)[0]["look"])
        self.assertEqual(self.moves("pride, chin down 4 degrees")["nod"], -4)

    def test_side_strength_and_duration(self):
        cue, = self.cues("left genuine smile 40% for .75s")
        self.assertEqual(cue["seconds"], .75)
        self.assertTrue(all(m["part"].startswith("left ") for m in cue["moves"]))
        self.assertEqual(max(m["amount"] for m in cue["moves"]), .4)
        self.assertIn("left brow up", self.moves("doubt on the left"))
        self.assertEqual(self.moves("right eye closed"), {"right eye closed": 1})
        self.assertEqual(self.moves("right lower lid up .6"), {"right lower lid up": .6})
        self.assertEqual(self.moves("raise my left inner eyebrow .5"), {"left inner brow up": .5})
        self.assertEqual(self.moves("lower right eyebrow .3"), {"right brow down": .3})
        self.assertEqual(self.moves("tighten left eye corner .7"), {"left eye corner tightened": .7})
        self.assertEqual(self.moves("raise lower eyelids .5"), {"lower lids up": .5})
        self.assertEqual(self.moves("upper lip rolled in"), {"upper lip rolled in": .65})
        self.assertEqual(self.moves("jaw left keep"), {"jaw left": .65})
        self.assertEqual(self.cues("left genuine smile, keep")[0]["seconds"], 0)

    def test_new_head_controls_are_independent_of_expressions(self):
        for word in ("inner brow lifts", "brows knitted", "lower lids lifted", "heavy lids",
                     "upper lids raised", "nose creases", "laughing cheeks", "corners tightened",
                     "corners drooped", "chin lifts"):
            self.assertEqual(self.moves(word + " .4"), {word: .4})
        line = express.read("[laughing cheeks .5s][laughing cheeks .5s][laugh]")
        self.assertEqual(len(line.express), 2)
        self.assertEqual(line.express[1]["after"], .5)
        self.assertIn("laugh", {m["part"] for m in line.express[1]["moves"]})

    def test_control_of_every_pair(self):
        for one in express.PAIRED.values():
            for side in ("left", "right"):
                part = side + " " + one
                self.assertEqual(self.moves(part + " .2"), {part: .2})

    def test_mixture_and_suppression(self):
        blend = self.moves("sadness .4 + genuine smile .6")
        self.assertEqual(blend["mouth corners up"], .6)
        self.assertEqual(blend["inner brows up"], .4)
        self.assertEqual(self.moves("anger .3 + fear .4")["brows down"], .45)
        self.assertEqual(self.moves("mixed anger .3 and fear .4"), self.moves("anger .3 + fear .4"))
        self.assertEqual(self.moves("anger 1 + fear 1")["brows down"], 1)
        self.assertEqual(self.moves("genuine smile, cheeks up 0")["cheeks up"], 0)
        self.assertLess(self.moves("suppressed anger")["brows down"], self.moves("anger")["brows down"])
        guarded = self.moves("hold back a laugh")
        self.assertIn("lips pressed", guarded)
        self.assertNotIn("jaw open", guarded)
        self.assertNotIn("laugh", guarded)

    def test_more_than_twelve_muscles_keeps_one_target_and_one_transition(self):
        text = "change to fear .5 + laugh .4 + sadness .3 over 3s"
        cues = self.cues(text)
        self.assertGreater(len(cues), 1)
        self.assertTrue(all(len(cue["moves"]) <= 12 for cue in cues))
        self.assertTrue(all(cue["ease"] == 3 and cue["seconds"] == 3.2 for cue in cues))
        self.assertEqual(sum(bool(cue.get("replace")) for cue in cues), 1)
        self.assertEqual(set(self.moves(text)), self.moves("fear").keys() | self.moves("laugh").keys() | self.moves("sadness").keys())

    def test_word_clock_and_transition_duration(self):
        line = express.read("[fear keep] Still [change to relief over 3s] here.")
        self.assertEqual(line, "Still here.")
        first, last = line.express
        self.assertEqual((first["at"], first["seconds"]), ("start", 0))
        self.assertEqual((last["at"], last["replace"], last["ease"], last["seconds"]), (2, True, 3, 3.2))
        slow, = self.cues("slowly smile 5s")
        self.assertEqual((slow["ease"], slow["seconds"]), (1.2, 5))
        self.assertNotIn("replace", slow)
        self.assertEqual(self.cues("gradually change to sadness over .8s keep")[0]["seconds"], 0)
        self.assertEqual(express.read("[slowly] Wait.").tone, [{"rate": -3}])

    def test_skin_and_eyes_have_independent_overrides(self):
        sweat, laugh = self.cues("sweat .6, laugh 3s")
        self.assertEqual(sweat["moves"], [{"part": "sweat", "amount": .6}])
        self.assertEqual((sweat["seconds"], laugh["seconds"]), (2.2, 3))
        self.assertIn("laugh", {m["part"] for m in laugh["moves"]})
        for label, key in (("blush", "blush"), ("paleness", "pale"), ("sweat", "sweat"),
                           ("watery eyes", "watery"), ("tears", "tears"), ("pupils", "pupil")):
            self.assertEqual(self.moves(label + " .4"), {key: .4})
            self.assertEqual(self.moves(label + " 0"), {key: 0})
            self.assertEqual(self.moves(label + " auto"), {key: -1})
            self.assertEqual(self.cues("auto " + label)[0]["seconds"], 0)
        self.assertEqual(self.moves("blink off, steady gaze, lids .35, focus 40cm"),
                         {"blink": 0, "steady": 1, "lids": .35, "focus": .4})
        self.assertEqual(self.moves("blink on, gaze auto, release lids, focus auto"),
                         {"blink": 1, "steady": 0, "release lids": 0, "focus": -1})
        self.assertEqual(self.moves("hold breath, resume breathing"), {"breath": 1})
        self.assertEqual(self.moves("focus .15m"), {"focus": .15})
        self.assertEqual(self.moves("focus 100 meters"), {"focus": 100})
        for text in ("focus .1m", "focus 1000m", "focus sideways"):
            self.assertTrue(express.read("[" + text + "]").unknown)

    def test_partner_target_survives_other_moves(self):
        for text, name, feature in (("look at Nia's mouth", "nia", "mouth"), ("look into Leo’s eyes", "leo", "eyes"),
                                    ("look at her lips", "her", "mouth"), ("look at the eyes of Leo", "leo", "eyes"),
                                    ("look at partner's eyes", "partner", "eyes"), ("look at his mouth", "him", "mouth")):
            cue, = self.cues("blink off, " + text + ", smile")
            self.assertEqual((cue["look"], cue["feature"]), ([{"at": name}], feature))
            self.assertNotIn("feature", self.cues(text + ", look at Mia")[0])
        self.assertEqual(self.moves("release gaze"), {"release gaze": 0})

    def test_authorship_and_storage_order(self):
        name = "my raised-eyebrow look"
        pose, save = self.cues("left brow up, save face " + name)
        self.assertEqual(pose["moves"][0]["part"], "left brow up")
        self.assertEqual(save["save"], name)
        self.assertNotIn("share", save)
        self.assertEqual(self.cues("share face " + name)[0]["share"], name)
        self.assertEqual(self.cues("use face 1")[0]["use"], "1")
        self.assertTrue(self.cues("use face slow brow")[0]["natural"])
        use, = self.cues("use face " + name + " from Leo .5 3s")
        self.assertNotIn("natural", use)
        self.assertEqual((use["use"], use["by"], use["strength"], use["seconds"]), (name, "leo", .5, 3))
        self.assertFalse(use["moves"])
        line = express.read("[record face brow and cheek] [left brow up] [right cheek up] [end face]")
        self.assertEqual(line.express[0]["record"], "brow and cheek")
        self.assertTrue(line.express[-1]["end"])
        self.assertEqual([c.get("after", 0) for c in line.express], [0, 1.1, 2.2, 3.3])
        for text in ("save face", "record face", "share face", "use face", "share smile", "end face smile", "save face " + "x" * 49):
            line = express.read("[" + text + "]")
            self.assertTrue(line.unknown, text)
            self.assertFalse(line.express)

    def test_body_controls_trembling_voice_and_prompt_examples(self):
        self.assertEqual(self.moves("left cheeks sucked .7"), {"left cheek sucked": .7})
        self.assertEqual(self.moves("cheeks sucked .7"), {"cheeks sucked": .7, "lips pushed out": .24})
        self.assertEqual(self.moves("right flare nostril .4"), {"right nasalis": .4})
        self.assertEqual(self.moves("breath depth .7, breath speed .4"), {"breathDepth": .7, "breathRate": .4})
        self.assertEqual(self.moves("breath rate auto"), {"breathRate": -1})
        line = express.read("[tremble .8] Hello [steady voice] there")
        self.assertEqual(line.tone, [{"at": 1, "tremble": .8}, {"at": 2, "tremble": 0}])
        self.assertFalse(line.express)
        for name in ("sadness", "anger", "fear", "surprise", "relief"):
            self.assertTrue(express.read("[" + name + "]").express)
        examples = re.findall(r"\[([^\]]+)\]", express.RULES)
        combinations = [x for x in examples if "+" in x]
        self.assertEqual(len(combinations), 3)
        self.assertTrue(all(len(self.cues(x)[0]["moves"]) >= 2 for x in combinations))

    def test_overflow_is_reported(self):
        self.assertEqual(len(express.read("[shake head]" * 9).express), 4)
        # Nine distinct adjacent cues yield 36 movements before clipping.
        line = express.read("[shake head][shake head slightly]" * 4 + "[shake head]")
        self.assertEqual(len(line.express), 32)
        self.assertIn("movements after cue 32", line.unknown)

    def test_focus_and_a_name_is_a_look(self):
        for text, at in (("focus computer", "computer"), ("focus on Nia", "nia")):
            self.assertEqual(self.cues(text)[0]["look"], [{"at": at}])
        for text, amount in (("focus .5m", .5), ("focus auto", -1), ("release focus", -1)):
            self.assertEqual(self.cues(text)[0]["moves"], [{"part": "focus", "amount": amount}])


if __name__ == "__main__":
    unittest.main()
