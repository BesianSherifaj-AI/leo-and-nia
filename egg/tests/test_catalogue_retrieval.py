"""When a catalogue row is told, and that the step it names first can be taken from where the resident is.

Every scene comes from the engine, and the text is what a turn carries: knowledge.guide and context.intent."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

EGG = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(EGG))
import act
import context
import knowledge
import resident

NEW = {"garage", "ride", "passenger", "drive", "road", "ask", "guide resident", "lift resident", "set down resident", "get off",
       "animal", "arena", "control", "material"}
SCENES = """
import {createWorld,enqueue,tick} from './web/engine.js'
import {compile,scene} from './web/agent.js'
import {attention} from './web/attention.js'
const s=createWorld(),out={}
const act=(who,step)=>{
  const {ops}=compile(s,who,step),p=s.people[who]
  enqueue(s,who,ops)
  for(let i=0;i<4800&&(p.action||p.queue.length);i++)tick(s,.05)
  const last=s.minds[who].practice.at(-1)
  if(!last.ok)throw Error(last.result)
}
const see=(name,who)=>{out[name]=scene(s,who,attention(s,who,true))}
see('foot','Leo')
act('Leo',{do:'garage',kind:'pickup',x:5,z:30})
see('parked','Leo')
act('Leo',{do:'ride',what:'Canyon pickup'})
see('driver','Leo')
act('Nia',{do:'passenger',what:'Canyon pickup'})
see('passenger','Nia')
console.log(JSON.stringify(out))
"""
# Nobody can ride an animal: a seat is always on a thing that drives or flies.

# Rows older than these fourteen that name a step which is not on offer there. They are reported, not repaired here.
# The lists can only get shorter. On foot the thing is missing: a clock, something held, the football, a sign or a gadget.
OLD_FOOT = set("clap|drop|gadgets|hold hand at exact height|kick|signs|water fountain".split("|"))
OLD_ABOARD = OLD_FOOT | set("""calculator|calendar|catch|chest|circle|contact stance|cooking|crops|desk files|eating|egg computer
egg python|follow|garden|give|go|greeting|hands|jump|kicad|lie down|ngspice|openscad|pantry|printer|sit|sit on the ground
spreadsheet|stand|throw|turn|walk|workshop""".replace("\n", "|").split("|"))


def setUpModule():
    run = subprocess.run(["node", "--input-type=module", "-e", SCENES], cwd=EGG, capture_output=True, text=True, encoding="utf-8", timeout=120)
    if run.returncode:
        raise AssertionError(run.stderr)
    global REAL
    REAL = json.loads(run.stdout.splitlines()[-1])


def block(text, small=False, scene=None):
    c = {**(scene or {}), "text": text}
    return "\n".join(t for t in (knowledge.guide(c, small), context.intent(c, small)) if t)


def named(text):
    """The JSON steps that the told rows name."""
    found, read = [], json.JSONDecoder()
    for at in re.finditer(r"(?:Example|First step:|Needed first: [^{]*) ?(?=\{)", text):
        try:
            found.append(read.raw_decode(text, at.end())[0])
        except ValueError:
            pass  # Cut at the limit of the block.
    return found


def told_steps(text):
    """(topic, step) for each step, by the row that names it."""
    parts = re.split(r"(?:About|For this order,) the ([^:\n]+):", text)
    return [(id, step) for id, body in zip(parts[1::2], parts[2::2]) for step in named(body)]


def about(text):
    return set(re.findall(r"(?:About|For this order,) the ([^:\n]+):", text))


class Retrieval(unittest.TestCase):
    def test_ordinary_orders_carry_the_same_block_as_before_the_fourteen_rows(self):
        """The text was recorded at 7d819cc, before these rows."""
        go = 'For this order, the go: Go to a listed person, place or thing. Your host is You. First step: {"do":"go","to":"You"}'
        hands = ('For this order, the hands: Pick up a small thing with take. You can then give it to someone or put it down. '
                 'First step: {"do":"take","what":"apple"}')
        for text, before in (
                ("Walk down the road", 'For this order, the walk: Move a measured distance in a straight line, then sideways. '
                                       'First step: {"do":"walk","forward":2,"right":1}'),
                ("Go to the garage", go), ("Go to the arena", go), ("Go for a ride with Nia", go),
                ("Carry the box to the garage", hands), ("Ask Nia to hand you the cup", hands), ("Take control of yourself", hands),
                ("Pick up the flash drive", hands),
                ("Stand in the road", 'For this order, the stand: Get up from a seat or the ground. First step: {"do":"stand"}'),
                ("Jump on the road", 'For this order, the jump: Jump in place and land before the next jump. First step: {"do":"jump","times":2}'),
                ("Flip the switch", 'For this order, the gadgets: Press a switch, open a door or use a gadget. '
                                    'First step: {"do":"use","what":"lever 1","at":"nothing"}'),
                ("Pet the cat", ""), ("Feed the cat", ""), ("Ask Nia to dance with you", ""), ("Get off the sofa", ""),
                ("Which material is the table made of", ""), ("Build an arena", ""), ("Remote control car", ""), ("Play football", "")):
            with self.subTest(text=text):
                self.assertEqual(block(text), before)

    def test_each_new_row_is_told_for_its_own_intent(self):
        for text, id in (("Place a vehicle beside the road", "garage"), ("Lay a road to the pond", "road"), ("Drive to the lake", "drive"),
                         ("Take the driver seat", "ride"), ("Take the passenger seat", "passenger"), ("Ask a resident a question", "ask"),
                         ("Use guide resident on her arm", "guide resident"), ("Use lift resident", "lift resident"),
                         ("Use set down resident", "set down resident"), ("Teach the dog a word", "animal"),
                         ("Arrange an arena match", "arena"), ("Save a material recipe", "material")):
            with self.subTest(text=text):
                self.assertIn(id, about(block(text, scene=REAL["foot"])))
        self.assertEqual(about(block("Get out of the car", scene=REAL["driver"])), {"get off"})
        switch = {**REAL["foot"], "controls": [{"thing": "t1", "name": "lamp", "part": "sw", "kind": "switch"}]}
        self.assertEqual(about(block("Move the joystick", scene=switch)), {"control"})
        self.assertEqual(about(block("Move the joystick", scene=REAL["foot"])), set())

    def test_a_drive_starts_from_where_the_resident_is(self):
        for scene, step in (("foot", {"do": "garage", "kind": "electric", "x": 5, "z": 30}), ("parked", {"do": "ride", "what": "Canyon pickup"}),
                            ("driver", {"do": "drive", "x": 5, "z": 23, "kmh": 12, "style": "careful"})):
            for small in (False, True):
                with self.subTest(scene=scene, small=small):
                    told = block("Drive to the lake", small, scene=REAL[scene])
                    self.assertEqual(about(told), {"drive"})
                    self.assertEqual(named(told), [step])
        self.assertEqual(named(block("Take the passenger seat", scene=REAL["parked"])), [{"do": "passenger", "what": "Canyon pickup"}])
        two = {**REAL["parked"], "rides": ["Comet kart", "Canyon pickup"]}
        self.assertEqual(named(block("Drive to the lake in the Canyon pickup", scene=two)), [{"do": "ride", "what": "Canyon pickup"}])

    def test_get_off_is_told_only_aboard(self):
        for text in ("Get off the sofa", "Get off", "Get out of the car"):
            for scene in ("foot", "parked"):
                self.assertNotIn('"get off"', block(text, scene=REAL[scene]), (text, scene))
        self.assertEqual(named(block("Get out of the car", scene=REAL["passenger"])), [{"do": "get off"}])

    def test_every_first_step_is_on_offer_where_it_is_told(self):
        """All topics, by each of their words, in each scene. A desk step has a form of its own and is left out."""
        words, failed = knowledge.dump()["alias"], {}
        for scene, c in REAL.items():
            schema = act.steps_schema(c)
            offered = {row["properties"]["do"]["enum"][0] for row in schema["anyOf"]}
            self.assertEqual("get off" in offered, scene in ("driver", "passenger"))
            for row in words:
                for small in (False, True):
                    told = block(row["word"], small, scene=c)
                    for id, step in told_steps(told):
                        if "do" not in step or step["do"] in ("open app", "run", "linux"):
                            continue
                        if step["do"] not in offered:
                            failed.setdefault(scene, set()).add(id)
                        elif id in NEW and step["do"] in ("garage", "ride", "passenger", "drive", "road", "get off"):
                            self.assertTrue(resident._fits(step, schema), (scene, step))
        print("first step not on offer:", {k: sorted(v) for k, v in failed.items()})
        for scene, ids in failed.items():
            self.assertEqual(ids & NEW, set(), scene)
        self.assertEqual(failed.get("foot", set()) | failed.get("parked", set()), OLD_FOOT)
        self.assertEqual(failed.get("driver", set()) | failed.get("passenger", set()), OLD_ABOARD)

    def test_every_remedy_of_the_new_rows_reaches_the_resident(self):
        aboard = {"Only the driver can steer.", "Close the boot first.", "Stop before using the door."}
        seen = set()
        for row in knowledge.dump()["fault"]:
            if row["machine"] not in NEW:
                continue
            done = [f"- {row['machine']}: did not work. {row['says']}"]
            for scene in ("driver", "passenger") if row["says"] in aboard else ("foot", "parked"):
                for small in (False, True):
                    told = knowledge.guide({**REAL[scene], "text": "go on", "done": done}, small)
                    self.assertEqual(told.splitlines()[-1:], ["After that refusal: " + row["remedy"]], (scene, row["says"]))
            seen.add(row["says"])
        self.assertLessEqual(aboard, seen)
        # Aboard nothing else is added: no guide, no advice for another place, and none once a later step worked.
        ride = REAL["driver"]
        self.assertEqual(knowledge.guide({**ride, "text": "workshop printer"}), "")
        self.assertEqual(knowledge.guide({**ride, "done": ["- road: did not work. Give one location."]}), "")
        self.assertEqual(knowledge.guide({**ride, "done": ["- drive: did not work. Close the boot first.", "- drive: Boot closed"]}), "")


if __name__ == "__main__":
    unittest.main()
