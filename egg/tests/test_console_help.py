import json
from pathlib import Path
import sqlite3
import unittest


class ConsoleHelp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.executescript(Path(__file__).resolve().parents[1].joinpath("knowledge.sql").read_text(encoding="utf-8"))

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def rows(self, intent):
        return self.db.execute("select position, device_role, cable_role, fields from console_help "
                               "where intent = ? order by position", (intent,)).fetchall()

    def test_wiring_uses_four_complete_leads_and_distinct_live_sockets(self):
        rows = self.rows("wire the game console")
        self.assertEqual([row[0] for row in rows], list(range(1, 9)))
        leads = {}
        for _, device_role, cable_role, fields in rows:
            event = json.loads(fields)
            self.assertEqual(set(event), {"op", "end", "port"})
            self.assertEqual(event["op"], "plug")
            ends = leads.setdefault(cable_role, {})
            self.assertNotIn(event["end"], ends)
            ends[event["end"]] = (device_role, event["port"])
        self.assertEqual(leads, {
            "powerLead1": {0: ("supply", "1"), 1: ("console", "power")},
            "powerLead2": {0: ("supply", "2"), 1: ("tv", "power")},
            "controllerCable": {0: ("controller", "out"), 1: ("console", "pad")},
            "videoCable": {0: ("console", "video"), 1: ("tv", "video")},
        })

    def test_device_contacts_offer_real_switch_input_and_press_release_fields(self):
        def contacts(intent):
            return [(role, cable, json.loads(fields)) for _, role, cable, fields in self.rows(intent)]
        power = {"op": "power", "on": True}
        self.assertEqual(contacts("switch on the game console"), [("console", None, power), ("tv", None, power)])
        self.assertEqual(contacts("select game console video"), [("tv", None, {"op": "input", "input": "video"})])
        self.assertEqual(contacts("light a game console beacon"), [
            ("controller", None, {"op": "button", "key": "light", "down": down}) for down in (True, False)])

    def test_unrelated_intents_return_no_contacts_or_general_topic(self):
        for phrase in ("restart", "light", "press", "turn on the lights", "open the Linux console", "power"):
            self.assertEqual(self.rows(phrase), [])
        self.assertIsNone(self.db.execute("select id from topic where id = 'game console'").fetchone())
