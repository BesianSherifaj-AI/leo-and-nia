"""The activity rows: told for their own phrases, where the activity is on offer, and in nobody else's order."""
import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import act
import context
import hands
import knowledge
import resident
from resident_help import help_for

ROWS = {"drawing activity": "draw", "rug building": "build", "outside building": "outside build", "inventing a gadget": "invent",
        "football game": "football", "making music": "music", "dance activity": "dance", "shooting hoops": "hoops",
        "tic-tac-toe": "tic-tac-toe", "using the telescope": "telescope", "talking face to face": "talk", "sleep activity": "sleep",
        "gallery visit": "gallery", "room lights": "lights", "outdoor walk": "walk", "resting awake": "rest awake", "watching somebody": "watch"}
PLACES = ["whiteboard", "easel", "table", "floor", "tablet", "garden wall"]
# A turn on foot as the engine sends it: every activity on offer, with its targets and minutes.
TURN = dict(name="Leo", agency=2, people=["You", "Nia"], cast=["Nia"], contactPeers=["Nia"], places=["table"], small=["apple"], explicitPause=True,
            available=[act.START_KEYS.get(v, v) for v in act.START],
            targetsByActivity={"draw": PLACES, "lights": ["day", "cozy"], "nap": ["bench", "floor"], "outside": ["pitch"],
                               "watch": ["Nia"], "gallery": ["1 · Boat"], "site": ["new ground"]})


def topic(id):
    return knowledge.rows("select * from topic where id = ?", id)[0]


def block(text, small=False, scene=TURN):
    c = {**scene, "text": text}
    return "\n".join(t for t in (knowledge.guide(c, small), context.intent(c, small)) if t)


def told(text, small=False, scene=TURN):
    """(row, its step) for each activity row in this turn."""
    parts = re.split(r"(?:About|For this order,) the ([^:\n]+):", block(text, small, scene))
    return {id: json.JSONDecoder().raw_decode(body, body.index('{"do"'))[0] for id, body in zip(parts[1::2], parts[2::2]) if id in ROWS}


class Activities(unittest.TestCase):
    def test_each_row_is_told_for_its_phrases_with_a_step_the_turn_accepts(self):
        self.assertEqual({json.loads(topic(id)["example"])["activity"] for id in ROWS}, set(ROWS.values()))
        for id, activity in ROWS.items():
            words = [r["word"] for r in knowledge.rows("select word from alias where machine = ?", id)]
            self.assertIn(id, words)
            self.assertEqual(topic(id)["activity"], act.activity_key(TURN, activity))
            for word in words:
                for small in (False, True):
                    with self.subTest(word=word, small=small):
                        step = told(f"Leo, please {word} now.", small).get(id)
                        self.assertEqual((step or {}).get("activity"), activity)
                        for listed in (False, True):
                            self.assertTrue(resident._fits(step, act.steps_schema(TURN, listed=listed)), step)
                        act._check_references(TURN, [dict(step)])

    def test_unrelated_orders_get_none_of_them(self):
        for text in ("Go to the table", "Give me the apple", "Print four bricks", "Cook a soup", "Water the plants in the garden",
                     "Send Nia a message", "Put the ball on the piano", "Walk two metres forward", "Turn around and look at the door",
                     "Build a machine with a battery", "Write a program that counts to ten", "Sit on the bench", "Drive to the lake",
                     "Did you sleep well?", "I am going to sleep, good night", "Watch out for the step", "What is on the gallery wall?", "Talk to me", "The lights are nice",
                     "Play football", "Ask Nia to dance with you", "Clap three times", "Nobody won, it was a draw"):
            for small in (False, True):
                self.assertEqual(told(text, small), {}, text)
                self.assertFalse({r["id"] for r in knowledge.lookup(text)} & set(ROWS), text)

    def test_no_other_subject_changes_its_rank(self):
        """The search index holds none of these words, so the scores of every older row are what they were."""
        self.assertEqual(knowledge.rows("select id from search where id in (%s)" % ",".join("?" * len(ROWS)), *ROWS), [])
        older = knowledge.rows("select word, machine from alias where machine not in (%s)" % ",".join("?" * len(ROWS)), *ROWS)
        for row in older:
            self.assertFalse(set(told(row["word"])), row["word"])
        # A subject that the order names keeps its place before a phrase that only mentions an activity.
        self.assertEqual(knowledge.lookup("play a song on your phone")[0]["id"], "phone")

    def test_an_activity_that_is_not_on_offer_is_not_told(self):
        for id, activity in ROWS.items():
            scene = {**TURN, "available": [v for v in TURN["available"] if v != act.activity_key(TURN, activity)]}
            self.assertNotIn(id, told(id, scene=scene))
        self.assertIn('First step: {"do":"get off"}', context.intent({**TURN, "riding": "kart", "text": "take a walk"}))
        self.assertEqual(context.intent({**TURN, "riding": "kart", "available": [], "text": "take a walk"}), "")

    def test_the_place_and_the_minutes_come_from_the_turn(self):
        for text, place in (("draw a boat", "whiteboard"), ("draw a boat on the easel", "easel"), ("draw a table", "whiteboard"),
                            ("paint a picture on the garden wall", "garden wall"), ("draw me a floor plan at the table", "table")):
            self.assertEqual(told(text)["drawing activity"]["target"], place, text)
        taken = {**TURN, "targetsByActivity": {**TURN["targetsByActivity"], "draw": ["garden wall"]}}
        self.assertEqual(told("draw a boat", scene=taken)["drawing activity"]["target"], "garden wall")
        for text, id in (("go to sleep", "sleep activity"), ("rest awake", "resting awake")):
            self.assertEqual(told(text)[id]["minutes"], 10)
        # Nia reads the name of the other one.
        nia = {**TURN, "name": "Nia", "people": ["You", "Leo"], "cast": ["Leo"]}
        self.assertEqual(told("talk to Leo", scene=nia)["talking face to face"]["together"], "Leo")

    def test_the_rows_are_short_clean_and_say_the_real_limits(self):
        for id in ROWS:
            row = topic(id)
            self.assertNotRegex(" ".join(map(str, row.values())), r"[?\ufffd]|Ã|â€")
            for small in (False, True):
                self.assertLessEqual(len(knowledge.guide({**TURN, "text": id}, small)), knowledge.MACHINE[small], id)
            self.assertIn(row["basics"], help_for({}, id))
        forms = {r["properties"]["activity"]["enum"][0]: r["properties"] for r in act.steps_schema(TURN)["anyOf"]
                 if r["properties"]["do"]["enum"] == ["start"]}
        for id, activity in (("sleep activity", "sleep"), ("resting awake", "rest awake")):
            self.assertEqual(forms[activity]["minutes"]["maximum"], 30)
            self.assertIn("minutes is 1 to 30", topic(id)["basics"])
        shot = hands.request("shot", {})[2]
        for field in ("power", "arc", "aim"):
            self.assertIn(f"{field} {shot[field]['minimum']} to {shot[field]['maximum']}", topic("shooting hoops")["basics"])


if __name__ == "__main__":
    unittest.main()
