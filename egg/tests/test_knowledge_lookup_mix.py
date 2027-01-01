"""The everyday wait row and the engineering tool rows do not take each other's place.

The tool rows mention the word wait in their purpose (wait "help ngspice"), so a plain wait finds them weakly.
This holds the intended ranking and what reaches a resident's prompt, not the search scores themselves.
"""
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import context
import knowledge

TOOLS = {"ngspice", "kicad", "openscad"}


def ids(text):
    return [row["id"] for row in knowledge.lookup(text, limit=3)]


def prompt(text, small=False):
    """What the turn carries from the catalogue: the guide when it takes the subject, else the short intent block."""
    c = {"text": text}
    return knowledge.guide(c, small) + "\n" + context.intent(c, small)


def strong(text):
    return [row["id"] for row in knowledge.lookup(text, limit=3) if row["score"] >= context.STRONG]


class WaitAndTools(unittest.TestCase):
    def test_a_plain_wait_is_about_waiting_and_no_tool_is_strong(self):
        for words in ("wait", "wait a moment", "wait for Nia", "Leo, wait here"):
            with self.subTest(words=words):
                self.assertEqual(ids(words)[0], "wait")
                self.assertFalse(TOOLS & set(strong(words)), strong(words))
                self.assertNotRegex(prompt(words), r"(?i)ngspice|kicad|openscad")

    def test_each_tool_is_found_by_its_own_wording_ahead_of_wait(self):
        for words, tool in (("simulate the circuit with ngspice", "ngspice"),
                            ("ngspice", "ngspice"),
                            ("make a kicad project for the indicator", "kicad"),
                            ("kicad", "kicad"),
                            ("design a case in openscad", "openscad")):
            with self.subTest(words=words):
                self.assertEqual(ids(words)[0], tool)
                self.assertEqual(strong(words)[0], tool)
                self.assertNotIn("wait", strong(words))
                shown = prompt(words)
                self.assertRegex(shown, r"(?:About|How to use|For this order,) the " + tool + ":")
                self.assertNotIn("the wait:", shown)
                # Said once: the guide and the intent block do not both carry the same subject.
                self.assertEqual(len(re.findall(r"the " + tool + ":", shown)), 1)

    def test_the_help_wording_of_a_tool_finds_the_tool_first(self):
        # A resident reads this wording in the tool rows and may repeat it in an order or a note.
        for tool in sorted(TOOLS):
            with self.subTest(tool=tool):
                self.assertEqual(ids("wait help " + tool)[0], tool)

    def test_waiting_for_a_print_keeps_the_printer_first_and_the_wait_useful(self):
        words = "wait for the print to finish"
        found = strong(words)
        self.assertEqual(found[0], "printer")
        self.assertIn("wait", found)
        self.assertFalse(TOOLS & set(found), found)
        self.assertRegex(prompt(words), r"(?:About|How to use|For this order,) the printer:")
        self.assertNotRegex(prompt(words), r"(?i)ngspice|kicad|openscad")

    def test_the_blocks_stay_inside_the_prompt_limit(self):
        for words in ("wait for Nia", "simulate the circuit with ngspice", "make a kicad project for the indicator",
                      "wait for the print to finish"):
            for small in (False, True):
                with self.subTest(words=words, small=small):
                    self.assertLessEqual(len(context.intent({"text": words}, small)),
                                         context.LIMITS["intent"][1 if small else 0])


if __name__ == "__main__":
    unittest.main()
