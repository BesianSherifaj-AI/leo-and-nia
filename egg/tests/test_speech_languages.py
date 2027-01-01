"""A language the owner can choose for his speech has to reach the live recognizer."""
import re
import sys
import unittest
from pathlib import Path

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import listen_stage as stages


class SpeechLanguages(unittest.TestCase):
    def test_every_offered_language_is_kept(self):
        row = next(line for line in (EGG / "web" / "panels.js").read_text(encoding="utf8").splitlines()
                   if "msg('My language')" in line)
        codes = re.findall(r"\['([a-z]{2})',msg\(", row.split("msg('My language')", 1)[1].split("()=>", 1)[0])
        self.assertIn("nl", codes)
        for code in codes:
            self.assertEqual(stages.options({"lang": [code]}, {})[0], code)
        self.assertEqual(stages.options({"lang": ["xx"]}, {})[0], "")


if __name__ == "__main__":
    unittest.main()
