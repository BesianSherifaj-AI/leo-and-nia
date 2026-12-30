"""Small-model answer recovery is schema-bound and never invents a choice."""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference
import mind
import repair
import resident


class StalledOrderTest(unittest.TestCase):
    def test_other_mind_wakes_without_the_order_finishing(self):
        gate = inference._Gate()
        gate.enter(-3, 2, 0)
        with self.assertRaises(RuntimeError):
            gate.enter(6, 2, 0)  # Give a new order the first reading time.
        gate.enter(6, 2, 1.9)  # No leave or notification from the stalled order.
        self.assertEqual((gate.busy, gate.urgent), (2, 1))
        with self.assertRaises(RuntimeError):
            gate.enter(6, 2, 0)
        gate.leave(6)
        gate.leave(-3)
        self.assertEqual((gate.busy, gate.urgent, gate.line), (0, 0, []))

    def test_capped_orders_do_not_reserve_the_only_remaining_slot(self):
        gate = inference._Gate()
        with patch.object(inference, "time") as clock:
            clock.monotonic.return_value = 70.
            gate.enter(-3, 3, 0)
            gate.enter(0, 3, 0)
            clock.monotonic.return_value += 10.
            with self.assertRaises(RuntimeError):
                gate.enter(-3, 3, 0)
            gate.enter(6, 3, 0)
            for rank in (6, 0, -3):
                gate.leave(rank)

    def test_stall_preserves_the_next_order_slot_and_new_batch_gets_priority(self):
        gate = inference._Gate()
        with patch.object(inference, "time") as clock:
            clock.monotonic.return_value = 40.
            gate.enter(-3, 4, 0)
            clock.monotonic.return_value += 10.
            gate.enter(6, 4, 0)
            gate.enter(5, 4, 0)
            with self.assertRaises(RuntimeError):
                gate.enter(6, 4, 0)
            gate.enter(-3, 4, 0)
            self.assertEqual((gate.busy, gate.urgent), (4, 2))
            for rank in (-3, -3, 6, 5):
                gate.leave(rank)
            gate.enter(-3, 4, 0)
            with self.assertRaises(RuntimeError):
                gate.enter(6, 4, 0)
            gate.leave(-3)


class RepairTest(unittest.TestCase):
    def setUp(self):
        self.context = {
            "agency": 2, "name": "Leo", "peer": "Nia", "people": ["Nia", "You"],
            "source": "self", "places": ["piano"], "small": ["pen"], "usable": ["switch"],
            "options": ["draw", "nothing"], "available": ["draw", "walk", "rest"],
            "activityNames": {"draw": "draw", "rest": "nothing"},
            "targetsByActivity": {"draw": ["board:a"], "rest": ["bench"]},
            "task": "Look at the piano.", "_room": 4096,
        }
        self.schema = None
        self.prompt = None
        valid = {"steps": [{"do": "look", "at": "piano"}], "then": "finished"}

        def ask(system, user, schema, **options):
            self.schema, self.prompt = schema, system + "\n" + user
            return valid

        with patch.object(resident, "_read", return_value={"mode": "pass"}):
            resident.turn("act", self.context, mind.identity(self.context), ask, lambda text: text)

    def test_five_hundred_mutations_of_real_decision_schema(self):
        base = {"steps": [{"do": "look", "at": "piano"}], "then": "finished"}
        compact = json.dumps(base, separators=(",", ":"))
        variants = [
            compact,
            "Here is my choice: " + compact + " I am done.",
            "```json\n" + compact + "\n```",
            "{steps:[{action:observe,at:piano,}],then:done,}",
            "{'steps':[{'do':'look','at':'piano'}],'then':'finished'}",
            '{"pasos":[{"acción":"mirar","at":"piano"}],"then":"finished"}',
            '{"result":' + compact + '}',
            '{"then":"finished","steps":{"do":"look","at":"piano"}}',
            '{"steps":[{"do":"walk","forward":"one","right":"zero"}],"then":"finished"}',
            '{"steps":[{"do":"look"}],"at":"piano","then":"finished"}',
        ]
        understood = 0
        for index in range(500):
            prefix = "Answer " + str(index) + ": " if index % 2 else ""
            suffix = "\nDone." if index % 3 else ""
            text = prefix + variants[index % len(variants)] + suffix
            answer = repair.read(text, self.schema)
            self.assertFalse(answer.problem, (index, text, answer.problem))
            self.assertTrue(resident._fits(answer, self.schema), (index, answer))
            expected = ({"steps": [{"do": "walk", "forward": 1, "right": 0}], "then": "finished"}
                        if index % len(variants) == 8 else base)
            self.assertEqual(dict(answer), expected, (index, text))
            understood += 1
        self.assertGreaterEqual(understood / 500, .90)

    def test_conflicting_aliases_and_multiple_decisions_do_nothing(self):
        conflict = repair.read(
            '{"steps":[{"do":"walk","action":"take","forward":"one","right":"zero"}],"then":"finished"}',
            self.schema,
        )
        self.assertTrue(conflict.problem)
        two = repair.read(
            '{"steps":[{"do":"look","at":"piano"}],"then":"finished"} '
            '{"steps":[{"do":"take","what":"pen"}],"then":"finished"}', self.schema)
        self.assertTrue(two.problem)
        self.assertEqual(dict(two), {})

    def test_word_numbers_and_real_inference_boundary(self):
        numeric = {"type": "object", "properties": {
            "amount": {"type": "number", "minimum": -2, "maximum": 2},
            "enabled": {"type": "boolean"},
        }, "required": ["amount", "enabled"]}
        answer = repair.read('{amount:"one point five", enabled:"yes"}', numeric)
        self.assertEqual(dict(answer), {"amount": 1.5, "enabled": True})
        from_model = inference._json({"content": "Choice: {steps:[{action:observe,at:piano}],then:done}"}, self.schema)
        self.assertEqual(dict(from_model), {"steps": [{"do": "look", "at": "piano"}], "then": "finished"})
        self.assertFalse(from_model.problem)

    def test_cut_keeps_only_complete_steps_and_compact_prompt_has_help_topics(self):
        cut = repair.read(
            '{"steps":[{"do":"look","at":"piano"},{"do":"take', self.schema)
        self.assertFalse(cut.problem)
        self.assertEqual(cut["steps"], [{"do": "look", "at": "piano"}])
        self.assertTrue(cut.cut)
        for ability in ("draw", "build", "make music"):
            self.assertIn(ability, self.prompt.casefold())
        self.assertIn("help ID", self.prompt)
        for topic in ("plans", "materials"):
            with self.subTest(topic=topic):
                from resident_help import help_for
                self.assertTrue(help_for(self.context, topic))

    def test_unclear_model_answer_returns_a_factual_no_action(self):
        def ask(system, user, schema, **options):
            return repair.Answer(problem="two distinct choices")

        result = resident.turn("act", self.context, "Voice.", ask, lambda text: text)
        self.assertEqual(result["mode"], "pass")
        self.assertNotIn("steps", result)
        self.assertNotIn("say", result)
        self.assertIn("unclear", result["problem"].lower())
        self.assertIn("nothing was done", result["problem"].lower())


if __name__ == "__main__":
    unittest.main()
