"""Deeper lookup on demand: help WORDS that names no known manual."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import knowledge
import mindstore
from resident_help import help_for

LEO = "11111111-aaaa-4aaa-8aaa-111111111111"
NEAR = {"stations": [{"id": "printer", "near": True, "state": "Tray empty."}]}


class HelpLookup(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.store = mindstore.Store(self.folder.name)
        self.addCleanup(self.store.close)
        self.store.mind(LEO).write([{"type": "metric", "kind": "act", "calls": 1, "chars": 1, "at": 1}])

    def test_a_known_manual_is_unchanged(self):
        text = help_for(NEAR, "printer")
        self.assertIn('"op":"print"', text)
        self.assertIn("How to use the printer:" if "How to use the printer:" in text else "The step operate", text)
        self.assertIn("workshop", help_for({}, "workshop").lower())

    def test_words_that_name_no_manual_return_purpose_prerequisites_and_procedure(self):
        text = help_for({}, "print four oak planks")
        best = knowledge.lookup("print four oak planks")[0]
        self.assertEqual(best["id"], "printer")
        self.assertIn(best["purpose"], text)
        for row in knowledge.prerequisites("printer"):
            self.assertIn(row["needs"], text)
            self.assertIn(row["get"], text)
        for row in knowledge.procedure("printer"):
            self.assertIn(row["step"], text)
        self.assertNotIn("Unavailable or unknown id", text)

    def test_several_near_matches_give_a_short_list_of_names(self):
        found = knowledge.lookup("print a battery")
        self.assertGreaterEqual(len(found), 2)
        self.assertGreaterEqual(found[1]["score"], found[0]["score"] * 0.85)
        text = help_for({}, "print a battery")
        self.assertIn("Several things match", text)
        self.assertIn("printer", text)
        self.assertIn("workshop", text)
        self.assertNotIn("Step by step", text)

    def test_a_weak_or_unknown_ask_stays_unknown(self):
        self.assertIn("Unavailable or unknown id", help_for({}, "missing"))
        self.assertIn("Unavailable or unknown id", help_for({}, "something random xyz"))

    def test_help_for_a_topic_id_uses_the_catalogue_when_no_manual_was_named(self):
        text = help_for({}, "notebook")
        self.assertIn(knowledge.lookup("notebook")[0]["purpose"], text)
        self.assertIn(knowledge.procedure("notebook")[0]["step"], text)


if __name__ == "__main__":
    unittest.main()
