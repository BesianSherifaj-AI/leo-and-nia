"""Create a disposable comparison room with the same poses and skills, no private history."""
from isolated import fixture, root
import sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(sys.argv[1]).resolve()
assert out.parent==root.parent and out.name.startswith("trial-")
out.mkdir(exist_ok=False)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--use-angle=d3d11'])
    p=b.new_page()
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture);p.goto('http://sim.test/')
    data=p.evaluate("""grips=>{
      const {sims,player,advance,objects,snapshot}=rig;
      sims.forEach((a,i)=>{if(!a.motor.load(grips[i]))throw Error('Grip rejected');});
      const item=objects.find(o=>o.key==='pen');
      item.pos.set(.6,.36,-.53);item.group.rotation.set(1.03,0,.11,'YXZ');
      for(let i=0;i<126;i++)advance(1/60);
      return snapshot(true)
    }""",json.loads((root/'training/grips.json').read_text()))
    (out/'egg-v1.json').write_text(json.dumps(data))
    b.close()
