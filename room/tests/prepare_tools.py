"""Create a new, paused, isolated test room with only verified skills."""
from isolated import fixture,root
import json
from playwright.sync_api import sync_playwright
save=root.parent/'SIM-data'/'trial-18743'/'egg-v1.json'
save.parent.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=b.new_page()
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    p.goto('http://sim.test/')
    seed=p.evaluate("""grips=>{
      const {sims,advance,snapshot,world}=rig;
      sims.forEach((a,i)=>{if(!a.motor.load(grips[i]))throw Error('Grip rejected');});
      for(let i=0;i<6;i++)advance(1/60);
      world.paused=true;
      return snapshot(true);
    }""",json.loads((root/'training/grips.json').read_text()))
    with save.open('x',encoding='utf8') as out:json.dump(seed,out)
    b.close()
print('Isolated seed ready',save)
