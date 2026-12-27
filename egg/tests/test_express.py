"""What residents write in brackets becomes movement, and nothing else does."""
from pathlib import Path
import sys
import unittest
from unittest import mock
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import express
import inference
import life


class Brackets(unittest.TestCase):
    def test_words_alone_move_nothing(self):
        for text in ("I am so happy, I could smile all day!", "Look at Leo, he laughs.", ""):
            line = express.read(text)
            self.assertEqual((str(line), list(line.express), list(line.tone)), (text, [], []))

    def test_cues_begin_with_the_next_word(self):
        line = express.read("[left brow up] Really? [look at Mia, lips pressed 2s] I do not think so.")
        self.assertEqual(line, "Really? I do not think so.")
        self.assertEqual([c["at"] for c in line.express], ["start", 2, 2])
        self.assertEqual(line.express[0]["moves"][0]["part"], "left brow up")
        self.assertEqual(line.express[1]["look"], [{"at": "mia"}])
        self.assertEqual(line.express[2]["seconds"], 2)

    def test_many_ways_to_say_the_same(self):
        part = lambda t: {m["part"] for c in express.read(t).express for m in c["moves"]}
        self.assertEqual(part("[raises an eyebrow]"), part("[brow up]"))
        self.assertEqual(part("[closes both eyes]"), {"eyes closed"})
        self.assertEqual(part("[smiles slightly]"), {"mouth corners up", "cheeks up"})
        self.assertEqual(part("[head tilting left]"), {"tilt"})
        self.assertEqual(part("[brow lifts slightly]"), {"brows up"})
        self.assertEqual(part("[head slightly to the left]"), {"turn"})
        self.assertEqual(part("[buz\u00ebqesh pak]"), {"mouth corners up", "cheeks up"})
        for text in ("[eyes to Leo]", "[head slightly toward Leo]", "[back to Leo]", "[look Leo]", "[kthehem te Leo]"):
            line = express.read(text)
            self.assertEqual((line.express[0]["look"], list(line.unknown)), ([{"at": "leo"}], []), text)

    def test_numbers_belong_to_the_movement_before_them(self):
        line = express.read("[brows up, 0.4, 2] Hm. [turn left, 30, 2] There.")
        self.assertEqual([(c["moves"][0]["amount"], c["seconds"]) for c in line.express], [(.4, 2), (-30, 2)])
        self.assertFalse(line.unknown)

    def test_a_vague_movement_is_explained_and_never_guessed(self):
        line = express.read("[head, 0.4, 2] Hm.")
        self.assertFalse(line.express)
        self.assertEqual(len(line.unknown), 1)
        self.assertIn("shake head", line.unknown[0])
        self.assertFalse(express.read("[brow soft] Hm.").unknown)

    def test_silent_unknown_and_denied(self):
        line = express.read("[nod]")
        self.assertEqual(str(line), "")
        self.assertTrue(line.express)
        self.assertEqual(list(express.read("[smolders] Hm.").unknown), ["smolders"])
        self.assertFalse(express.read("[not smiling] Hm.").express)

    def test_brackets_in_a_row_follow_each_other(self):
        starts = [c.get("after", 0) for c in express.read("[look up] [lips pressed 2s] [smile]").express]
        self.assertEqual(starts, [0, 1.1, 3.1])
        self.assertEqual([c.get("after", 0) for c in express.read("[look up] Oh. [smile] Yes.").express], [0, 0])

    def test_voice_and_hands(self):
        line = express.read("[quieter] It is a secret. [pause 1s, both hands out palm up] Nobody knows.")
        self.assertIn({"volume": 45}, line.tone)
        self.assertIn({"at": 5, "ms": 1000}, line.tone)
        hands = next(c for c in line.express if c["right"])
        self.assertEqual(hands["right"][0]["at"][0], -hands["left"][0]["at"][0])
        self.assertEqual(express.read("[points to the piano] There.").express[0]["right"], [{"point": "piano"}])

    def test_tremble_reaches_the_live_voice_field_on_its_word(self):
        with mock.patch.object(inference, "decide", lambda *a, **k: {"say": "[tremble .8] Hello."}), \
             mock.patch.object(inference, "room", lambda: 4000):
            row = life.think("line", {"name": "Nia", "persona": "Curious.", "cast": ["Leo"], "peer": "Leo", "conversation": []})
        self.assertEqual(row["say"], "Hello.")
        self.assertEqual(row["tone"], [{"at": 1, "tremble": .8}])

    def test_every_value_is_in_range(self):
        for text in ("[smile 900%, turn left 400 degrees, look up 99s] a", "[" + "grin, " * 30 + "] b", "[lean forward strongly] c"):
            for cue in express.read(text).express:
                self.assertLessEqual(cue["seconds"], 30)
                self.assertLessEqual(len(cue["moves"]), 12)
                for move in cue["moves"]:
                    self.assertLessEqual(abs(move["amount"]), 75)

    def test_through_the_door_of_the_mind(self):
        asked = []

        def decide(messages, schema, **options):
            asked.append((messages, schema))
            return {"say": "[wink] Morning, Leo.", "gesture": "none", "then": "finished"}
        with mock.patch.object(inference, "decide", decide), mock.patch.object(inference, "room", lambda: 4000):
            r = life.think("line", {"name": "Nia", "persona": "Curious.", "cast": ["Leo"], "peer": "Leo", "conversation": []})
            life.think("line", {"name": "Nia", "persona": "Curious.", "cast": ["Leo"], "peer": "Leo",
                                "conversation": [], "help": "expression"})
        self.assertEqual(r["say"], "Morning, Leo.")
        self.assertTrue(r["express"])
        self.assertIn('help expression', asked[0][0][0]["content"])
        self.assertIn("brackets", asked[0][0][0]["content"].casefold())
        self.assertIn(express.RULES, asked[-1][0][-1]["content"])

    def test_a_nod_is_an_answer(self):
        with mock.patch.object(inference, "decide", lambda *a, **k: {"say": "[nod]"}), mock.patch.object(inference, "room", lambda: 4000):
            r = life.think("reply", {"name": "Leo", "persona": "Calm.", "cast": ["Nia"], "peer": "Nia", "text": "Are you well?"})
        self.assertEqual(r["say"], "")
        self.assertTrue(r["express"])


if __name__ == "__main__":
    unittest.main()
