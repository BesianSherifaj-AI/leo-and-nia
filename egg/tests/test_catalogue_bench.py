"""Bench tools by name: the scene of the engine, the answer form, the compiled step and the guide, in one run."""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

EGG = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(EGG))
import act
import context
import knowledge
import resident
from resident_help import help_for

with patch.dict(sys.modules, inference=SimpleNamespace()):
    import life  # noqa: F401  The import order of the other catalogue tests.

PLAY = """
import {createWorld,enqueue,tick} from './web/engine.js'
import {compile,scene} from './web/agent.js'
import {attention} from './web/attention.js'
import {god} from './web/god.js'
const s=createWorld(),out={receipts:[]},see=()=>scene(s,'Leo',attention(s,'Leo',true))
s.settings={...s.settings,auto:false,voice:false};s.people.You.away=true
Object.assign(s.people.Leo,{x:3.43,z:3.1,yaw:0});tick(s,.05)
out.empty=see()
const host=god(s,{})
host.thing('spawn','bench tool set',{x:3.45,y:.78,z:1.05,support:true});tick(s,.05)
out.start=see()
for(const step of JSON.parse(process.env.STEPS)){
  const p=s.people.Leo,job=compile(s,'Leo',step)
  if(job.bad)throw Error(job.result)
  enqueue(s,'Leo',job.ops)
  for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,.05)
  out.receipts.push(s.minds.Leo.practice.at(-1).result)
}
out.end=see()
console.log(JSON.stringify(out))
"""
SEAT = {"do": "use", "what": "nail 1", "at": "wooden block"}
HIT = {"do": "use", "what": "hammer", "at": "nail 1"}
WORDS = ("hammer", "nail", "screw", "screwdriver", "bench tools")


def play(*steps):
    run = subprocess.run(["node", "--input-type=module", "-e", PLAY], cwd=EGG, capture_output=True, text=True, encoding="utf-8",
                         timeout=120, env={**os.environ, "STEPS": json.dumps(steps)})
    if run.returncode:
        raise AssertionError(run.stderr)
    return json.loads(run.stdout.splitlines()[-1])


def block(text, scene, small=False):
    c = {**scene, "text": text}
    return "\n".join(t for t in (knowledge.guide(c, small), context.intent(c, small)) if t)


class Bench(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.seen = play(SEAT, HIT)

    def accept(self, step, c):
        self.assertTrue(resident._fits(step, act.steps_schema(c)), step)
        act._check_references(c, [dict(step)])

    def test_the_hammer_passes_the_check_compiles_and_drives_the_nail(self):
        self.accept(SEAT, self.seen["start"])
        self.accept(HIT, self.seen["end"])
        self.assertEqual(self.seen["receipts"][0], "Seated nail 1")
        self.assertRegex(self.seen["receipts"][1], r"^Nail depth [1-9]")

    def test_the_guide_names_the_next_step_that_is_possible_now(self):
        for small in (False, True):
            for scene, text, step in (("start", "Leo, hammer the nail into the block", SEAT), ("end", "Leo, hammer the nail into the block", HIT),
                                      ("start", "Use the screwdriver", {"do": "use", "what": "screw 1", "at": "wooden block"})):
                told = block(text, self.seen[scene], small)
                self.assertIn("About the bench tools: ", told)
                self.assertEqual(told.count("bench tools:"), 1)
                self.assertIn(json.dumps(step, separators=(",", ":")), told)
                self.accept(step, self.seen[scene])
                self.assertLessEqual(len(told), 520 if small else 850)

    def test_tools_that_nobody_named_are_not_explained(self):
        for text in ("Say hello to Nia", "Go to the table", "Write a program that counts to ten"):
            self.assertEqual(block(text, self.seen["start"]), block(text, {**self.seen["start"], "bench": None}), text)
            self.assertNotIn("bench tools", block(text, self.seen["start"]))

    def test_without_tools_every_turn_is_what_it_was_before_this_row(self):
        """The same turns with the row taken out of the database again."""
        c = self.seen["empty"]
        self.assertNotIn("bench", c)
        texts = [row["word"] for row in knowledge.dump()["alias"]] + ["Hit the nail with the hammer", "Take a hammer and go to Nia", "screw the lamp in", ""]

        def everything():
            return [(t, small, block(t, c, small), knowledge.lookup(t), help_for({**c, "help": t}, t)) for t in texts for small in (False, True)]

        now = everything()
        for text, _, told, _, _ in now:
            self.assertNotIn("bench tools", told, text)
        db = knowledge._open()
        db.execute("pragma query_only = off")
        try:
            db.execute("begin")
            for table, column in (("scene", "subject"), ("procedure", "subject"), ("fault", "machine"), ("alias", "machine"), ("topic", "id")):
                self.assertGreater(db.execute(f"delete from {table} where {column} = 'bench tools'").rowcount, 0, table)
            before = everything()
        finally:
            db.rollback()
            db.execute("pragma query_only = on")
        self.assertEqual(now, before)
        self.assertTrue(knowledge.find("hammer"))

    def test_a_refusal_brings_its_remedy(self):
        for row in knowledge.rows("select says, remedy from fault where machine = 'bench tools'"):
            told = knowledge.guide({**self.seen["end"], "text": "go on", "done": [f"- use hammer on nail 1: did not work. The block {row['says']}"]})
            self.assertEqual(told, "After that refusal: " + row["remedy"])

    def test_the_manual_is_there_where_the_tools_are(self):
        self.assertIn("Step by step", help_for({**self.seen["start"], "help": "bench tools"}, "bench tools"))
        self.assertNotIn("Step by step", help_for({**self.seen["empty"], "help": "bench tools"}, "bench tools"))


if __name__ == "__main__":
    unittest.main()
