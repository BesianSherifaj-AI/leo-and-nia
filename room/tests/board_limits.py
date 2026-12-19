"""Break sensor inputs in an isolated egg. No host, live save, or LM access."""
import json
from playwright.sync_api import sync_playwright
from isolated import fixture, root

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    grips=json.loads((root/'training/grips.json').read_text('utf8'))
    for fault in ['untrained','hide pen','open fingers','blindfold','blank board']:
        p.goto('http://sim.test/')
        r=p.evaluate("""([fault,grips])=>{
          const {sims,body,advance,world,kit,physical}=rig;
          const id=fault==='blank board'?1:0,a=sims[id];
          if(fault!=='untrained'&&!a.motor.load(grips[id]))throw Error('Missing grip');
          const sense=body.sense;
          let changed=false,at=null;
          const control=physical.control;
          physical.control=(who,cmd)=>control(who,changed&&who===a&&fault==='open fingers'?
            {...cmd,fingers:[0,0,0,0,0]}:cmd);
          body.sense=(who)=>{
            sense(who);
            if(who===a && fault==='hide pen')delete a.sight.pen;
            if(who===a && fault==='blindfold' && changed)a.sight={};
          };
          for(let i=0;i<3;i++)advance(1/60);
          a.study.start(null,null,id?'erase_ink':'draw_circle',true);
          for(let j=0;j<6500&&a.study.active;j++){
            const s=a.study.status();
            if(!changed&&s.contact>=30){at=kit.ink.length;changed=true;}
            if(changed&&fault==='open fingers')
              physical.control(a,{side:'right',fingers:[0,0,0,0,0]});
            advance(1/60);
          }
          return {...a.study.status(),at,marks:kit.ink.length};
        }""",[fault,grips])
        print(fault,r,flush=True)
        assert not r["active"]
        if fault in ('open fingers','blindfold'):
            assert r["at"]>0 and r['marks']<200 and 30<=r['contact']<80
            if fault=='blindfold':assert r['status']=='Board occluded'
            else:assert r['status']=='No secure floor grip' and r['drops']==1 and r['misses']==5 and not r['lifts']
        else:
            assert r["marks"]==0 and r["contact"]==0
            if fault=='untrained':assert r['status']=='No verified grip yet. Use direct hand control or verify a grip first.'
            if fault=='hide pen':assert r['seen']==0
            if fault=='blank board':assert r['status']=='No blue ink found'
    browser.close()
