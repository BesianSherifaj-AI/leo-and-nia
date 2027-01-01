"""The body and object-handling rows reach the right order, stay short, fit the answer form and do not take over other subjects."""
import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ability_wear
import act
import context
import knowledge
import resident

BODY = ("body", "catch", "circle", "clap", "contact stance", "express", "hold hand at exact height", "kick", "lie down",
        "point", "sit on the ground", "throw", "wardrobe", "wear")
SCENE = dict(people=["You", "Nia"], contactPeers=["Nia"], small=["apple", "orange", "football"], places=["table", "pitch", "red goal"],
             rides=[], holding="apple", ball=True, clock=True)


def topic(id):
    return knowledge.rows("select * from topic where id = ?", id)[0]


def block(id, text, small=False):
    told = [b for b in ("\n" + knowledge.guide({"text": text}, small)).split("\nAbout the ") if b.startswith(id + ": ")]
    return "About the " + told[0] if told else ""


class Body(unittest.TestCase):
    def test_orders_find_their_step(self):
        for text, subject in (("Leo, raise your arms", "body"), ("wave to Nia", "body"), ("nod", "body"), ("catch the ball", "catch"),
                              ("walk around the table twice", "circle"), ("clap three times", "clap"), ("brace yourself", "contact stance"),
                              ("smile", "express"), ("show me a thumbs up", "express"), ("kick the football to Nia", "kick"),
                              ("raise your hand to 150 centimetres", "hold hand at exact height"), ("lie down here", "lie down"),
                              ("point at the door", "point"), ("sit on the floor", "sit on the ground"), ("throw the apple to Nia", "throw"),
                              ("put on your boots", "wardrobe"), ("go to the wardrobe", "wardrobe"), ("change your outfit", "wear"),
                              ("dye your hair red", "wear")):
            with self.subTest(text=text):
                self.assertEqual(knowledge.lookup(text)[0]["id"], subject, knowledge.lookup(text))

    def test_other_orders_keep_their_subject(self):
        for text, subject in (("sit on the bench", "sit"), ("sit down", "sit"), ("stand up", "stand"), ("walk two metres", "walk"), ("hold hands with Nia", "greeting"),
                              ("press down on her arm", "pressing"), ("give me the apple", "hands"), ("look at Nia", "look"), ("turn around", "turn")):
            with self.subTest(text=text):
                self.assertEqual(knowledge.lookup(text)[0]["id"], subject, knowledge.lookup(text))
        for text in ("draw a circle", "what is the point of that", "paint a face", "build a stage"):
            self.assertFalse([r for r in knowledge.lookup(text) if r["id"] in BODY and r["score"] >= context.STRONG], text)
            self.assertEqual(knowledge.guide({"text": text}), "", text)

    def test_each_guide_is_short_and_shows_the_example(self):
        for id in BODY:
            words = [r["word"] for r in knowledge.rows("select word from alias where machine = ? and names = 1", id)]
            self.assertTrue(words, id)
            for word in words:
                for small in (False, True):
                    told = block(id, word, small)
                    self.assertIn(topic(id)["example"], told, word)
                    self.assertLessEqual(len(told), knowledge.MACHINE[small], word)
                    self.assertLessEqual(len(knowledge.guide({"text": word}, small)), knowledge.TOTAL, word)

    def test_every_step_fits_the_answer_form(self):
        data, seen = knowledge.dump(), set()
        texts = [(r["id"], r["example"]) for r in data["topic"]] + [(r["subject"], r["step"]) for r in data["procedure"]]
        texts += [(r["machine"], t) for r in data["fault"] for t in re.findall(r'\{"[^}]*\}', r["remedy"])]
        texts += [(r["id"], t) for r in data["topic"] for t in re.findall(r'\{"do"[^}]*\}', r["basics"])]
        for id, text in texts:
            if id in BODY:
                step = json.loads(text)
                for listed in (False, True):
                    self.assertTrue(resident._fits(step, act.steps_schema(SCENE, listed=listed)), (id, text))
                act._check_references(SCENE, [step])
                seen.add(step["do"])
        self.assertLessEqual(set(BODY), seen)

    def test_the_words_and_limits_are_the_ones_of_the_form(self):
        forms = {r["properties"]["do"]["enum"][0]: r["properties"] for r in act.steps_schema(SCENE)["anyOf"]}
        body = topic("body")["basics"]
        for words in (act.ARMS, act.FINGERS, act.HEADS):
            self.assertIn(", ".join(words) + ".", body)
        self.assertEqual(forms["body"]["poses"]["maxItems"], 6)
        for id, field, text in (("circle", "times", "1 to 20"), ("point", "seconds", "1 to 20"), ("throw", "power", "10 to 100"), ("kick", "power", "0 to 100"),
                                ("contact stance", "tension", "0 to 1")):
            rule = forms[id][field]
            self.assertEqual(f"{rule['minimum']} to {rule['maximum']}", text)
            self.assertIn(text, topic(id)["basics"])
        rule = forms["hold hand at exact height"]["centimetres"]
        self.assertTrue(rule["minimum"] <= 90 and rule["maximum"] == 197)
        for mode in forms["contact stance"]["mode"]["enum"]:
            self.assertIn(mode, topic("contact stance")["basics"])
        self.assertIn(", ".join(act.OUTFITS[:-1]) + " or " + act.OUTFITS[-1], topic("wear")["basics"])
        self.assertLessEqual(max(len(json.loads(r["step"])["command"]) for r in knowledge.procedure("wardrobe")), ability_wear.fields()["command"]["maxLength"])

    def test_steps_told_as_bound_to_a_place_are_offered_so(self):
        offered = lambda **c: {r["properties"]["do"]["enum"][0] for r in act.steps_schema({**SCENE, **c})["anyOf"]}
        self.assertIn("kick", offered())
        self.assertNotIn("kick", offered(ball=False))
        self.assertIn("go to the pitch first", topic("kick")["purpose"])
        self.assertNotIn("contact stance", offered(contactPeers=[]))

    def test_a_refusal_brings_its_way_out(self):
        for row in knowledge.dump()["fault"]:
            if row["machine"] in BODY:
                told = knowledge.guide({"done": [f"- {row['machine']}: did not work. " + row["says"] + "."]})
                self.assertEqual(told, "After that refusal: " + row["remedy"])
                self.assertLessEqual(len(told), 240)

    def test_the_rows_are_clean_text(self):
        for table, column in (("topic", "id"), ("fault", "machine"), ("procedure", "subject"), ("alias", "machine")):
            for row in knowledge.dump()[table]:
                if row[column] in BODY:
                    self.assertNotRegex(" ".join(map(str, row.values())), r"[?\ufffd]|Ã|â€")


if __name__ == "__main__":
    unittest.main()
