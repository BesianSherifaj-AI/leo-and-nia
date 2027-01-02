"""A turn that moves the body knows the names it needs, and a free choice starts with what is here. No model."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(EGG), str(EGG / "tests" / "lab")]
import act
import life
import mind
import turn_sizes

JPG = "data:image/jpeg;base64,AA=="
BASE = dict(name="Leo", agency=2, source="self", cast=["Nia"], people=["Nia", "You"], where="In the Egg.",
            places=["telescope"], available=["draw", "stargaze"], activityNames={"stargaze": "telescope"},
            options=["telescope", "drawing or painting", "go on with: a sketch", "nothing"], story=["09:30 I sat down."])


def asked(kind, answers, room=16384, **facts):
    """The result of one turn and every question that was put to the model for it."""
    calls, answers = [], iter(answers)

    def decide(messages, schema, **options):
        calls.append((messages, schema, options))
        return next(answers)
    with patch.object(life.inference, "room", return_value=room), patch.object(life.inference, "decide", side_effect=decide), \
            patch.object(life.inference, "warm", return_value=False):
        return life.think(kind, {**BASE, **facts}), calls


class Evening(unittest.TestCase):
    """Real contexts of four minutes in the real engine."""
    @classmethod
    def setUpClass(cls):
        run = subprocess.run(["node", str(EGG / "tests" / "lab" / "turn_contexts.mjs"), "70"], capture_output=True, encoding="utf8", check=True)
        cls.turns = [t for t in json.loads(run.stdout) if t["kind"] != "deepthink"]

    def test_no_turn_loses_the_names_of_places_people_and_things(self):
        mind.clear_pages()
        kinds = set()
        for t in self.turns:
            kinds.add(t["kind"])
            row = turn_sizes.sizes(t["kind"], t["c"])
            self.assertEqual(row["cut"], 0, t["kind"])
            if t["kind"] == "choose":
                self.assertLess(row["text"], mind.ACTING)
            elif t["kind"] in ("act", "hear"):
                self.assertLess(row["text"], mind.ACTING)
                text = turn_sizes.text_of(turn_sizes.built(t["kind"], t["c"])[0][-1])
                for name in ("Places: ", "People: ", "Take: ", "You are standing"):
                    self.assertIn(name, text)
            else:
                self.assertLess(row["text"], 10500, t["kind"])
        self.assertLessEqual({"act", "hear", "choose", "line", "asked"}, kinds)

    def test_a_free_choice_with_much_behind_it_keeps_its_facts(self):
        mind.clear_pages()
        c = [t["c"] for t in self.turns if t["kind"] == "choose"][-1]
        c = {**c, "story": [f"{9 + i // 60:02d}:{i % 60:02d} I did thing number {i} near the pond and talked about clouds and wood." for i in range(90)],
             "orderRows": [dict(id=f"j{i}", text=f"a longer own work of mine, number {i}, with quite a few words in it", status="paused",
                                sourceKind="resident", sourceName=c["name"]) for i in range(8)]}
        row = turn_sizes.sizes("choose", c)
        self.assertEqual(row["cut"], 0)
        self.assertLess(row["text"], mind.ACTING)

    def test_guide_and_memory_page_stay_the_same_from_turn_to_turn(self):
        mind.clear_pages()
        for name in ("Leo", "Nia"):
            heads = [tuple(map(turn_sizes.text_of, turn_sizes.built(t["kind"], t["c"])[0][:2]))
                     for t in self.turns if t["name"] == name][4:]
            self.assertEqual(len({guide for guide, _ in heads}), 1)
            self.assertEqual(len({page for _, page in heads}), 1)


class FreeChoice(unittest.TestCase):
    NEAR = dict(closeBy=dict(steps={"telescope": 1.2, "drawing or painting": 5.5, "music": .5}, things=["apple 0.8 m"],
                             own=["go on with: a sketch"], asks=["Nia: Look with me?"]),
                deeds=["You have been on the same spot for 3 minutes."])

    def test_the_question_starts_with_what_is_here(self):
        _, calls = asked("choose", [{"do": "nothing", "minutes": 1}], **self.NEAR)
        text = turn_sizes.text_of(calls[0][0][-1])
        here = text.index("Right here, right now:")
        self.assertLess(here, text.index("Your time."))
        block = text[here:text.index("Your time.")]
        for row in ("telescope (1.2 m)", "apple 0.8 m", "go on with: a sketch", "Nia: Look with me?", "same spot for 3 minutes"):
            self.assertIn(row, block)
        self.assertNotIn("drawing", block, "five metres away is not close")
        self.assertNotIn("music", block, "only what can be chosen now")
        self.assertEqual(text.count("same spot for 3 minutes"), 1)

    def test_every_choice_stays_open_and_nothing_near_says_nothing(self):
        _, with_near = asked("choose", [{"do": "nothing", "minutes": 1}], **self.NEAR)
        _, without = asked("choose", [{"do": "nothing", "minutes": 1}])
        self.assertEqual(with_near[0][1], without[0][1])
        self.assertNotIn("Right here", turn_sizes.text_of(without[0][0][-1]))

    def test_facts_reach_the_other_turns_but_not_a_host_order(self):
        for kind, extra in (("line", dict(peer="Nia")), ("asked", {"from": "Nia", "text": "Talk?"}), ("act", dict(task="look"))):
            _, calls = asked(kind, [{"wait": "pass"}], deeds=self.NEAR["deeds"], **extra)
            self.assertIn("same spot for 3 minutes", turn_sizes.text_of(calls[0][0][-1]), kind)
        _, calls = asked("act", [{"wait": "attend"}], deeds=self.NEAR["deeds"], task="look", source="host", must=True)
        self.assertNotIn("same spot", turn_sizes.text_of(calls[0][0][-1]))

    def test_time_on_one_spot_is_told_once(self):
        _, calls = asked("choose", [{"do": "nothing", "minutes": 1}], freshFacts=["You have not moved for 3 minutes."], **self.NEAR)
        self.assertNotIn("on the same spot", turn_sizes.text_of(calls[0][0][-1]))

    def test_contact_grip_hints_stand_only_where_steps_are_chosen(self):
        for kind, shown in (("choose", False), ("line", False), ("act", True)):
            _, calls = asked(kind, [{"wait": "pass"}], contactFacts=["Leo: balance stable."], contactHint="Push a raised hand.", peer="Nia", task="x")
            self.assertEqual("Push a raised hand." in turn_sizes.text_of(calls[0][0][-1]), shown, kind)


class HelpInTheSameTurn(unittest.TestCase):
    YES = {"answer": "yes, now"}
    ASK = {"from": "Nia", "text": "Look with me?"}

    def test_the_page_comes_at_once_and_the_start_stays_the_same(self):
        result, calls = asked("asked", [{"wait": "help expression", "note": "1 Nia asks"}, self.YES], **self.ASK)
        self.assertEqual(result["answer"], "yes, now")
        self.assertEqual(result["edits"], [{"slot": 0, "text": "Nia asks"}])
        self.assertEqual(len(calls), 2)
        first, second = (turn_sizes.text_of(call[0][-1]) for call in calls)
        self.assertTrue(second.startswith(first))
        self.assertIn("Save a still pose with", second[len(first):])
        self.assertEqual(calls[0][0][:2], calls[1][0][:2])
        self.assertEqual(calls[0][1], calls[1][1])

    def test_a_second_request_for_help_goes_back_to_the_world(self):
        result, calls = asked("asked", [{"wait": "help expression"}, {"wait": "help eyes"}], **self.ASK)
        self.assertEqual((result["mode"], result["text"], len(calls)), ("help", "eyes", 2))

    def test_a_wrong_answer_after_the_page_is_corrected_with_the_page_in_sight(self):
        for facts in ({}, dict(image=JPG)):
            result, calls = asked("asked", [{"wait": "help expression"}, {"answer": "perhaps"}, self.YES], **self.ASK, **facts)
            self.assertEqual((result["answer"], len(calls)), ("yes, now", 3))
            last = turn_sizes.text_of(calls[2][0][-1])
            self.assertIn("could not be used", last) if not facts else None
            self.assertEqual(last.count("Save a still pose with"), 1)

    def test_a_picture_is_not_sent_twice(self):
        _, calls = asked("asked", [{"wait": "help expression"}, self.YES], image=JPG, **self.ASK)
        self.assertIsInstance(calls[0][0][-1]["content"], list)
        self.assertIsInstance(calls[1][0][-1]["content"], str)
        self.assertTrue(calls[1][2]["text_correction"])
        self.assertIn("No new picture is attached", calls[1][0][-1]["content"])

    def test_things_that_must_be_looked_at_and_unknown_words_go_the_old_way(self):
        seen = dict(attention=dict(targets=[dict(id="thing:apple", label="apple")]))
        for wait in ("help thing:apple", "help flurb"):
            result, calls = asked("asked", [{"wait": wait}], **self.ASK, **seen)
            self.assertEqual((result["mode"], len(calls)), ("help", 1), wait)

    def test_a_small_model_and_a_rented_one_keep_one_question_a_turn(self):
        _, calls = asked("asked", [{"wait": "help expression"}], room=4096, **self.ASK)
        self.assertEqual(len(calls), 1)
        from types import SimpleNamespace as Bag
        with patch.object(life.inference, "_server", Bag(choice=Bag(provider="vast"))):
            _, calls = asked("asked", [{"wait": "help expression"}], **self.ASK)
        self.assertEqual(len(calls), 1)

    def test_an_invitation_is_not_spent_on_a_note_alone(self):
        import resident
        _, calls = asked("asked", [self.YES], **self.ASK)
        schema = calls[0][1]
        self.assertFalse(resident._fits({"note": "Nia asks"}, schema))
        self.assertTrue(resident._fits({"answer": "no", "note": "Nia asks"}, schema))
        self.assertTrue(resident._fits({"wait": "later 20", "note": "Nia asks"}, schema))


class Form(unittest.TestCase):
    def test_an_empty_list_of_steps_carries_no_copy_of_all_steps(self):
        import resident
        _, calls = asked("act", [{"steps": [], "then": "stop"}], task="look", explicitPause=True, clock="10:00:00")
        schema = calls[0][1]
        stop = [b for b in schema["anyOf"] if b["required"] == ["steps", "then"]][1]
        self.assertLess(len(json.dumps(stop["properties"]["steps"])), 200)
        self.assertTrue(resident._fits({"steps": [], "then": "stop"}, stop))
        self.assertFalse(resident._fits({"steps": [{"do": "sit"}], "then": "stop"}, stop))


if __name__ == "__main__":
    unittest.main()
