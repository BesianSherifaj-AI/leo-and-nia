"""Which steps, activities and stations have no row in knowledge.sql yet. Covered means that a tested example uses it.
The lists below can only get shorter: something new without a row fails here, and so does a covered name still listed."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

EGG = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(EGG))
import act
import knowledge

STEPS = set("""animal|arena|ask|body|catch|circle|clap|contact stance|control|drive|drop|eat|examine|express|follow|garage|get off|give|go|greet
guide resident|hold hand at exact height|jump|kick|lie down|lift resident|look|material|passenger|phone|point|push resident|ride|road|say
set down resident|set text|sit|sit on the ground|stand|throw|turn|use|walk|wardrobe|wear|write""".replace("\n", "|").split("|"))
ACTIVITIES = set("""draw|build|outside build|invent|football|music|dance|hoops|tic-tac-toe|garden|cook|telescope|talk|sleep|snack
gallery|lights|walk|rest awake|watch""".replace("\n", "|").split("|"))
STATIONS = set()

# Everything within reach at once, on foot and on a vehicle.
FOOT = dict(name="Leo", people=["You", "Nia"], cast=["Nia"], places=["table"], small=["apple", "football"], rides=["kart"], labels=["sign 1"],
            usable=["lamp"], animalNames=["Rex"], contactPeers=["Nia"], holding="apple", food=True, ball=True, clock=True, phone=True,
            explicitPause=True, stations=[{"id": "printer", "near": True}], controls=[{"thing": "t1", "part": "sw", "kind": "switch"}])
WORLDS = [FOOT, {**FOOT, "holding": ""}, {**FOOT, "riding": "kart"}]


def offered():
    return [row["properties"] for c in WORLDS for listed in (False, True) for row in act.steps_schema(c, listed=listed)["anyOf"]]


def told():
    """Each JSON step that stands in the catalogue."""
    data = knowledge.dump()
    texts = [r["example"] for r in data["operation"] + data["topic"]] + [r["step"] for r in data["procedure"]]
    return [json.loads(t) for t in texts + [r["get"] for r in data["prerequisite"]]]


class Coverage(unittest.TestCase):
    def compare(self, kind, found, covered, listed):
        missing = found - covered
        print(f"{kind}: {len(found)} in all, {len(missing)} without a row: " + ", ".join(sorted(missing)))
        self.assertEqual(sorted(missing - listed), [], f"new {kind} without a row in knowledge.sql")
        self.assertEqual(sorted(listed - missing), [], f"{kind} covered or gone, take them off the list")

    def test_steps(self):
        found = {fields["do"]["enum"][0] for fields in offered()}
        source = "".join((EGG / name).read_text(encoding="utf-8") for name in
                         ("act.py", "ability_animals.py", "ability_arena.py", "ability_drive.py"))
        written = set(re.findall(r'\badd\("([^"]+)"', source))
        self.assertEqual(sorted(written - found), [], "WORLDS does not bring out every step")
        self.compare("steps", found, {step["do"] for step in told() if "do" in step}, STEPS)

    def test_activities(self):
        found = {value for fields in offered() if fields["do"]["enum"] == ["start"] for value in fields["activity"]["enum"]}
        self.assertEqual(sorted(set(act.START) - found), [])
        self.compare("activities", found, {step["activity"] for step in told() if step.get("do") == "start"}, ACTIVITIES)

    def test_stations(self):
        """The machines the engine reports to somebody in the room."""
        code = ("import {createWorld} from './web/engine.js';import {scene} from './web/agent.js';import {attention} from './web/attention.js';"
                "const s=createWorld();console.log(JSON.stringify(scene(s,'Leo',attention(s,'Leo',true)).stations.map(q=>q.id)))")
        run = subprocess.run(["node", "--input-type=module", "-e", code], cwd=EGG, capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        found = set(json.loads(run.stdout.splitlines()[-1]))
        self.assertTrue(found)
        self.compare("stations", found, {row["id"] for row in knowledge.dump()["machine"]}, STATIONS)


if __name__ == "__main__":
    unittest.main()
