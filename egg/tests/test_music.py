"""Offline music language and schema checks. No model or browser access."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ability_music
import hands
import resident


class MusicTest(unittest.TestCase):
    def test_new_forms_and_old_notes_use_the_real_resident_schema(self):
        rules, task, fields, options = hands.request("phrase", {"music": {"now": "bar 2 of 8"}})
        self.assertIn("bar 2 of 8", task)
        self.assertIn("Silence", rules)
        self.assertGreater(options["tokens"], 500)
        schema = {"anyOf": resident._ways("phrase", fields, True)}
        for raw in [dict(action="write", abc="K:D\nz8 |", then="keep going"),
                    dict(action="sound", sound="Gold", controls=dict(wave="sine", echo=.3), then="finished"),
                    dict(action="edit", voice="LH", bar=4, abc="Z", then="keep going"),
                    dict(notes=["C4 1"], bpm=90, then="finished"), dict(then="give up")]:
            self.assertTrue(resident._fits(raw, schema), json.dumps(raw))
        for raw in [dict(action="edit", bar=17, then="finished"), dict(notes=["C4 1"], then="finished"),
                    dict(action="automatic", then="finished")]:
            self.assertFalse(resident._fits(raw, schema))

    def test_words_are_checked_separately_from_rhythm(self):
        raw = dict(action="write", abc='K:C\nV:RH\n"C"[CE]2 z6 |\nw: Star', then="finished")
        self.assertEqual(ability_music.checked(raw), raw)
        with self.assertRaises(ValueError):
            hands.checked("phrase", {"abc": "K:C\nZ\nw: https://example.com/"})

