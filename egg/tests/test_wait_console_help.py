"""Explicit help follows the visible game rig without borrowing a private order."""
import json
import re
import unittest

import test_console_guide as guide
from resident_help import help_for


class WaitConsoleHelp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        guide.ConsoleGuide.setUpClass()
        cls.rig = guide.ConsoleGuide()

    def test_setup_then_play_only_when_the_controller_is_ready(self):
        for state, verb in [({}, "take"), ({"hand": "powerLead1"}, "plug"),
                            (self.rig.WIRED, "power"),
                            ({**self.rig.WIRED, "on": ("console", "tv"), "input": "other"}, "input")]:
            scene = self.rig.scene(**state)
            answer = help_for(scene, "console")
            forms = re.findall(r'\{"do".*?\}', answer)
            self.assertEqual(len(forms), 1, answer)
            action = json.loads(forms[0])
            self.assertEqual(action.get("op", action["do"]), verb)
            self.assertTrue(guide.resident._fits(action, guide.act.steps_schema(scene)))
            guide.act._check_references(scene, [action])

        ready = self.rig.scene(**self.rig.WIRED, on=("console", "tv"), picture="play")
        answer = help_for(ready, "console")
        self.assertIn("op=button", answer)
        self.assertIn(self.rig.dev["controller"], answer)
        self.assertNotIn("op=unplug", answer)
        busy = help_for({**ready, "full": True}, "console")
        self.assertNotIn("op=button", busy)
        self.assertIn('{"do":"drop"}', busy)

    def test_only_explicit_help_for_an_available_rig(self):
        scene = self.rig.scene()
        for lead in scene["console"]["leads"]:
            lead["by"] = "Nia"
        secret = "PRIVATE ORDER: light a beacon on the game console"
        dirty = dict(scene, text=secret, task=secret, instruction=secret, feedback=secret, plan=secret)
        answer = help_for(dirty, "console")
        self.assertEqual(answer, help_for(scene, "console"))
        self.assertNotIn(secret, answer)
        self.assertNotIn("op=button", answer)
        self.assertNotIn('{"do"', answer)
        for other in (dict(scene, riding=True), dict(scene, console=None), dict(scene, app="linux")):
            self.assertNotIn(self.rig.dev["controller"], help_for(other, "console"))
        self.assertEqual(help_for(scene, "jump"), help_for(dict(scene, console=None), "jump"))
