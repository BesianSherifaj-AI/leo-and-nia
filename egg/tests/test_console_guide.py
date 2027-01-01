"""The console guide: only the next missing step of the rig that is here, with its live ids."""
import json
import re
import sys
import unittest
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent)]
import act
import knowledge
import resident
from test_console_step import play, step

ORDER = "Leo, set up the game console"
LEADS = {"powerLead1": "power", "powerLead2": "power", "controllerCable": "usb", "videoCable": "video"}
SOCKETS = {("supply", "1"): "power", ("supply", "2"): "power", ("console", "power"): "power", ("tv", "power"): "power",
           ("controller", "out"): "usb", ("console", "pad"): "usb", ("console", "video"): "video", ("tv", "video"): "video"}


class ConsoleGuide(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.start = play()["seen"][0]
        cls.role = {d["id"]: d["role"] for d in cls.start["console"]["devices"] + cls.start["console"]["leads"]}
        cls.dev = {role: ident for ident, role in cls.role.items()}

    def told(self, c, text=ORDER, small=False, **more):
        return knowledge.guide({**c, "text": text, **more}, small)

    def next(self, c, **more):
        told = self.told(c, **more)
        found = re.findall(r'\{"do".*?\}', told)
        self.assertEqual(len(found), 1, told)
        value = json.loads(found[0])
        self.assertTrue(resident._fits(value, act.steps_schema(c)), value)
        act._check_references(c, [dict(value)])
        return value

    def scene(self, **change):
        """The rig after some contacts: ends by lead role, what is on, what is held."""
        c = json.loads(json.dumps(self.start))
        game = c["console"]
        for lead in game["leads"]:
            lead["ends"] = [end and {"deviceId": self.dev[end[0]], "port": end[1]} for end in change.get(lead["role"], [None, None])]
            if change.get("hand") == lead["role"]:
                lead["hand"] = "right"
        used = [(end["deviceId"], end["port"]) for lead in game["leads"] for end in lead["ends"] if end]
        for lead in game["leads"]:
            other = next((end for end in lead["ends"] if end), None)
            lead["fits"] = [] if all(lead["ends"]) else [
                {"deviceId": self.dev[role], "port": port} for (role, port), kind in SOCKETS.items()
                if kind == LEADS[lead["role"]] and (self.dev[role], port) not in used
                and not (kind == "power" and other and (self.role[other["deviceId"]] == "supply") == (role == "supply"))]
        for d in game["devices"]:
            if d["role"] in ("console", "tv"):
                d["on"] = d["role"] in change.get("on", ())
        game.update(input=change.get("input", "video"), pressed=change.get("pressed", []), **({"picture": change["picture"]} if "picture" in change else {}))
        c["holding"] = bool(change.get("hand"))
        return c

    WIRED = dict(powerLead1=[("supply", "1"), ("console", "power")], powerLead2=[("supply", "2"), ("tv", "power")],
                 controllerCable=[("controller", "out"), ("console", "pad")], videoCable=[("console", "video"), ("tv", "video")])

    def test_following_it_step_by_step_wires_and_starts_a_fresh_rig(self):
        state, seen = {}, []
        for _ in range(20):
            c = self.scene(**state)
            if not self.told(c):
                break
            value = self.next(c)
            seen.append(value.get("op", value["do"]))
            if value["do"] == "take":
                state["hand"] = next(lead["role"] for lead in c["console"]["leads"] if lead["name"] == value["what"])
            elif value["op"] == "plug":
                ends = state.setdefault(self.role[value["cableId"]], [None, None])
                ends[value["end"]] = (self.role[value["deviceId"]], value["port"])
            elif value["op"] == "power":
                state["on"] = (*state.get("on", ()), self.role[value["deviceId"]])
        self.assertEqual(seen, ["take", "plug", "plug"] * 4 + ["power", "power"])
        self.assertEqual({k: state[k] for k in self.WIRED}, self.WIRED)

    def test_leads_and_ends_are_interchangeable_and_what_is_right_stays(self):
        c = self.scene(powerLead2=[("console", "power"), ("supply", "1")], powerLead1=[None, ("tv", "power")], hand="powerLead1")
        self.assertEqual(self.next(c), step("plug", cableId=self.dev["powerLead1"], end=0, deviceId=self.dev["supply"], port="2"))

    def test_after_the_wiring_only_what_is_still_off_or_wrong_is_told(self):
        self.assertEqual(self.next(self.scene(**self.WIRED, on=("console",))), step("power", deviceId=self.dev["tv"], on=True))
        self.assertEqual(self.next(self.scene(**self.WIRED, on=("console", "tv"), input="other")), step("input", deviceId=self.dev["tv"], input="video"))
        ready = dict(self.WIRED, on=("console", "tv"), picture="play")
        self.assertEqual(self.told(self.scene(**ready)), "")
        self.assertEqual(self.next(self.scene(**ready), text="Light a beacon on the game console"),
                         step("button", deviceId=self.dev["controller"], key="light", down=True))
        self.assertEqual(self.next(self.scene(**ready, pressed=["light"]), text="Light a beacon on the game console"),
                         step("button", deviceId=self.dev["controller"], key="light", down=False))

    def test_a_lead_somebody_else_holds_is_not_offered(self):
        c = self.scene()
        for lead in c["console"]["leads"][:2]:
            lead["by"] = "Nia"
        self.assertEqual(self.next(c), {"do": "take", "what": "controllerCable"})

    def test_nothing_without_a_rig_for_other_words_or_at_the_desk(self):
        bare = {k: v for k, v in self.start.items() if k != "console"}
        for small in (False, True):
            self.assertEqual(self.told(bare, small=small), "")
            self.assertLessEqual(len(self.told(self.start, small=small)), 520 if small else 850)
            self.assertIn("About the game console", self.told(self.start, small=small))
        for text in ("Say hello to Nia", "open the Linux console", "turn on the lights", "restart", "press light", "play a game"):
            self.assertEqual(self.told(self.start, text=text), self.told(bare, text=text), text)
        self.assertEqual(self.told(self.start, app="workshop"), self.told(bare, app="workshop"))

    def test_a_private_order_gives_nothing_to_a_public_turn(self):
        public = {**self.start, "private": False, "queue": [ORDER], "said": [ORDER], "plan": ORDER, "thought": ORDER, "goal": ORDER,
                  "doing": ORDER, "done": ["- console plug: did not work."], "feedback": ORDER}
        self.assertEqual(self.told(public, text="What a nice day"), "")


if __name__ == "__main__":
    unittest.main()
