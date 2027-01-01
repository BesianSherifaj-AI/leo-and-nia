"""The console step: the engine's scene, the answer form, the reference check and the compiled step, in one run."""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

EGG = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(EGG))
import act
import resident

PLAY = """
import {enqueue,tick} from './web/engine.js'
import {compile,scene} from './web/agent.js'
import {attention} from './web/attention.js'
import {runDevices} from './web/circuits.js'
import {fixture} from './tests/fixtures/console-rig.mjs'
const {s,devices}=fixture({sameSide:true}),see=()=>scene(s,'Leo',attention(s,'Leo',true)),p=s.people.Leo
Object.assign(p,{x:3.3,z:2.2,yaw:0});runDevices(s,.1);tick(s,.03)
const out={devices,seen:[see()]}
for(const raw of JSON.parse(process.env.STEPS)){
  const step=JSON.parse(JSON.stringify(raw),(k,v)=>k.endsWith('Id')?devices[v]:v),job=compile(s,'Leo',step)
  if(job.bad)throw Error(job.result)
  enqueue(s,'Leo',job.ops)
  for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,1/30)
  if(!s.minds.Leo.practice.at(-1).ok)throw Error(s.minds.Leo.practice.at(-1).result)
  out.seen.push(see())
}
console.log(JSON.stringify(out))
"""


def play(*steps):
    run = subprocess.run(["node", "--input-type=module", "-e", PLAY], cwd=EGG, capture_output=True, text=True, encoding="utf-8",
                         timeout=120, env={**os.environ, "STEPS": json.dumps(steps)})
    if run.returncode:
        raise AssertionError(run.stderr)
    return json.loads(run.stdout.splitlines()[-1])


def step(op, **fields):
    return {"do": "console", "rig": "den", "op": op, **fields}


class ConsoleStep(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        out = play({"do": "take", "what": "powerLead1"}, step("plug", cableId="powerLead1", end=0, deviceId="supply", port="1"))
        cls.dev, (cls.start, cls.holding, cls.half) = out["devices"], out["seen"]

    def fits(self, value, c):
        return resident._fits(value, act.steps_schema(c))

    def plug(self, lead, end, device, port):
        return step("plug", cableId=self.dev[lead], end=end, deviceId=self.dev[device], port=port)

    def test_a_turn_without_a_rig_has_no_such_step_and_no_word_of_it(self):
        bare = {k: v for k, v in self.start.items() if k != "console"}
        for listed in (False, True):
            verbs = [row["properties"]["do"]["enum"][0] for row in act.steps_schema(bare, listed=listed)["anyOf"]]
            self.assertNotIn("console", verbs)
        self.assertNotIn("console", act.menu(bare).lower())
        self.assertNotIn("Game console", act.scene(bare))
        self.assertIn("console", act.menu(self.start))

    def test_the_form_takes_live_ids_only(self):
        good = [step("power", deviceId=self.dev["console"], on=True), step("input", deviceId=self.dev["tv"], input="video"),
                step("button", deviceId=self.dev["controller"], key="light", down=True), self.plug("powerLead1", 0, "supply", "2")]
        for value in good:
            self.assertTrue(self.fits(value, self.start), value)
        bad = [step("power", deviceId=self.dev["supply"], on=True), step("power", deviceId="t99", on=True),
               {**good[0], "rig": "other"}, self.plug("powerLead1", 0, "console", "video"), self.plug("videoCable", 0, "supply", "1"),
               {**good[3], "cableId": "t99"}, step("button", deviceId=self.dev["controller"], key="reset", down=True)]
        for value in bad:
            self.assertFalse(self.fits(value, self.start), value)
            with self.assertRaises(ValueError):
                act._check_references(self.start, [dict(value)])

    def test_a_plug_needs_its_lead_in_hand_or_taken_earlier_in_the_plan(self):
        value = self.plug("powerLead1", 0, "supply", "1")
        with self.assertRaisesRegex(ValueError, "[Tt]ake"):
            act._check_references(self.start, [dict(value)])
        act._check_references(self.start, [{"do": "take", "what": "powerLead1"}, dict(value)])
        act._check_references(self.holding, [dict(value)])

    def test_after_a_plug_the_used_socket_and_end_are_gone_and_can_be_unplugged(self):
        self.assertFalse(self.fits(self.plug("powerLead1", 1, "supply", "1"), self.half))
        with self.assertRaises(ValueError):
            act._check_references(self.half, [self.plug("powerLead1", 0, "console", "power")])
        act._check_references(self.half, [self.plug("powerLead1", 1, "console", "power")])
        out = step("unplug", cableId=self.dev["powerLead1"], end=0, deviceId=self.dev["supply"], port="1")
        self.assertTrue(self.fits(out, self.half))
        act._check_references(self.half, [out])
        self.assertFalse(self.fits(out, self.holding))

    def test_the_scene_names_devices_leads_and_what_is_plugged(self):
        told = act.scene(self.half)
        for ident in self.dev.values():
            self.assertIn(ident, told)
        self.assertIn(f"end 0 in {self.dev['supply']} 1", told)
        self.assertIn("right hand", told)


if __name__ == "__main__":
    unittest.main()
