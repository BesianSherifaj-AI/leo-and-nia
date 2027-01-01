"""When a catalogue row is told, and that the step it names first can be taken from where the resident is.

Every scene comes from the engine, and the text is what a turn carries: knowledge.guide and context.intent."""
import json
import os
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
let s=createWorld()
const out={}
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
// Nia drives alone.
s=createWorld()
act('Leo',{do:'garage',kind:'electric',x:5,z:30})
act('Nia',{do:'ride',what:'Tide electric'})
see('taken','Leo')
// A kart stands nearer than the car.
s=createWorld()
act('Leo',{do:'garage',kind:'electric',x:10,z:30})
act('Leo',{do:'garage',kind:'kart',x:5,z:30})
see('two','Leo')
// Leo's car stands outside and Nia is indoors, where nothing of it can be seen.
s=createWorld()
act('Leo',{do:'garage',kind:'electric',x:-20,z:45})
see('unseen','Nia')
// What Nia is told is done in that same world.
if(process.env.TOLD){
  act('Nia',JSON.parse(process.env.TOLD))
  const car=s.things.find(t=>t.vehicle)
  out.result={vehicles:s.things.filter(t=>t.vehicle).length,driver:car.rider}
}
console.log(JSON.stringify(out))
"""
# Nobody can ride an animal: a seat is always on a thing that drives or flies.

# Rows older than these fourteen that name a step which is not on offer there. They are reported, not repaired here.
# The lists can only get shorter. On foot the thing is missing: a clock, something held, the football, a sign or a gadget.
OLD_FOOT = set("clap|drop|gadgets|hold hand at exact height|kick|signs|water fountain".split("|"))
OLD_INDOORS = OLD_FOOT | {"catch"}
# Aboard every such step begins with getting off.
OLD_ABOARD = set()
# Whole examples that the form or the names of some scene refuse.
OLD_EXAMPLE = OLD_INDOORS | {"eating", "give", "hands", "throw"}


def play(told=""):
    run = subprocess.run(["node", "--input-type=module", "-e", SCENES], cwd=EGG, capture_output=True, text=True, encoding="utf-8", timeout=120,
                         env={**os.environ, "TOLD": told})
    if run.returncode:
        raise AssertionError(run.stderr)
    return json.loads(run.stdout.splitlines()[-1])


def setUpModule():
    global REAL
    REAL = play()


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

    def test_a_vehicle_out_of_sight_is_boarded_and_no_second_one_is_placed(self):
        for text in ("Drive the car to the lake", "Get in the car"):
            for small in (False, True):
                self.assertEqual(named(block(text, small, scene=REAL["unseen"])), [{"do": "ride", "what": "Tide electric"}], text)
        step = named(block("Get in the car", scene=REAL["unseen"]))[0]
        self.assertTrue(resident._fits(step, act.steps_schema(REAL["unseen"])))
        act._check_references(REAL["unseen"], [dict(step)])
        self.assertEqual(play(json.dumps(step))["result"], {"vehicles": 1, "driver": "Nia"})

    def test_the_free_seat_of_the_meant_vehicle_is_named(self):
        car = {"do": "ride", "what": "Tide electric"}
        beside = {"do": "passenger", "what": "Tide electric"}
        for scene, text, step in (("taken", "Get in the car", beside), ("taken", "Drive the car to the lake", beside),
                                  ("two", "Get in the car", car), ("two", "Take the passenger seat", beside),
                                  ("two", "Drive to the lake in the kart", {"do": "ride", "what": "Comet kart"}),
                                  ("two", "Drive to the lake", {"do": "ride", "what": "Comet kart"})):
            with self.subTest(scene=scene, text=text):
                self.assertEqual(named(block(text, scene=REAL[scene])), [step])
        full = {**REAL["taken"], "vehicles": [{**REAL["taken"]["vehicles"][0], "passenger": "You"}]}
        self.assertEqual(named(block("Get in the car", scene=full)), [{"do": "go", "to": "Tide electric"}])
        told = knowledge.guide({**REAL["taken"], "text": "go on", "done": ["- ride: did not work. Nia already has that seat."]})
        self.assertIn("passenger", told)

    def test_a_passenger_is_not_told_to_drive(self):
        told = block("Drive to the lake", scene=REAL["passenger"])
        self.assertEqual(named(told), [{"do": "ask", "who": "Leo", "text": "Please drive us there."}])
        self.assertEqual(named(block("Drive to the lake", scene={**REAL["passenger"], "private": True})), [{"do": "get off"}])
        self.assertEqual(REAL["driver"]["seat"], "driver")
        self.assertEqual(named(block("Drive to the lake", scene=REAL["driver"]))[0]["do"], "drive")

    def test_the_control_example_is_a_real_input_of_the_scene(self):
        for kind, value in (("joystick", {"x": 0, "y": 1}), ("remote", {"x": 0, "y": 1}), ("button", 1), ("switch", 1), ("lever", 1), ("slider", 1), ("dimmer", 1)):
            other = {"thing": "t9", "name": "lamp", "part": "sw", "kind": "switch"}
            scene = {**REAL["foot"], "controls": [{"thing": "t3", "name": "crane", "part": "stick", "kind": kind}]}
            step, = named(block("Use the machine input", scene=scene))
            self.assertEqual(step, {"do": "control", "thing": "t3", "part": "stick", "value": value})
            self.assertTrue(resident._fits(step, act.steps_schema(scene)), step)
            if kind == "joystick":
                scene["controls"].insert(0, other)
                self.assertEqual(named(block("Move the joystick", scene=scene)), [step])
        tap = {**REAL["foot"], "controls": [{"thing": "t3", "name": "basin", "part": "tap", "kind": "tap"}]}
        self.assertEqual(about(block("Use the machine input", scene=tap)), set())

    def test_nia_does_not_read_her_own_name_as_the_other(self):
        for text in ("Ask a resident a question", "Use lift resident", "Arrange an arena match", "Point at the door"):
            told = block(text, scene=REAL["unseen"])
            self.assertIn("Leo", told, text)
            self.assertNotIn("Nia", told, text)
            self.assertIn("Nia", block(text, scene=REAL["foot"]), text)

    def test_aboard_a_step_of_the_ground_begins_with_getting_off(self):
        for scene in ("driver", "passenger"):
            for text in ("Go to the table", "Walk two metres", "Sit down", "Take the apple", "Cook a soup", "Lay a road"):
                with self.subTest(scene=scene, text=text):
                    self.assertEqual(named(block(text, scene=REAL[scene])), [{"do": "get off"}])
            self.assertEqual(named(block("Look at Nia", scene=REAL[scene]))[0]["do"], "look")
            self.assertEqual(block("Get in the car", scene=REAL[scene]), "")

    def test_every_example_is_accepted_in_its_scene(self):
        """The whole step against the form and the names of the scene, not only its kind."""
        failed = {}
        for scene, c in REAL.items():
            schema = act.steps_schema(c)
            for row in knowledge.dump()["alias"]:
                for small in (False, True):
                    for id, step in told_steps(block(row["word"], small, scene=c)):
                        if "do" not in step or step["do"] in ("open app", "run", "linux"):
                            continue  # A desk step has a form of its own.
                        try:
                            self.assertTrue(resident._fits(step, schema))
                            act._check_references(c, [dict(step)])
                        except (AssertionError, ValueError):
                            failed.setdefault(id, {}).setdefault(scene, step)
        print("example not accepted:", failed)
        self.assertEqual(set(failed) & NEW, set())
        self.assertEqual(set(failed), OLD_EXAMPLE)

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
        for scene in ("taken", "two", "unseen"):
            self.assertLessEqual(failed.get(scene, set()), OLD_INDOORS, scene)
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
