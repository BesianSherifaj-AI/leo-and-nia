"""A new isolated room for each LM Studio resident. Copy only verified motor state."""
import argparse,sys,json,os,base64
from playwright.sync_api import sync_playwright
from isolated import fixture,root
from pathlib import Path
sys.path.insert(0,str(root))
from intelligence import think

def skill_copy():
    f=json.loads(Path(os.environ.get('EGG_SNAPSHOT',root.parent/'SIM-data/egg-v1.json')).read_text('utf-8'))
    return [a['skill'] for a in f['people'][1:]]

parser=argparse.ArgumentParser()
parser.add_argument('--mark',default="With the pen in hand, would you like to make your own blue mark on the board?")
parser.add_argument('--live-clock',action='store_true',help='Pace integration steps and allow further independent decisions after the request.')
args=parser.parse_args()
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    for i,skill in enumerate(skill_copy()):
        p=browser.new_page()
        p.on('pageerror',lambda e:print(e.stack))
        p.add_init_script("window.__SIM_ENGINE='isolated'")
        if os.getenv('EGG_DEDICATED')=='1':
            p.add_init_script("window.__SIM_MODELS={Leo:'evolution-leo',Nia:'evolution-nia'}")
        p.route('**/*',fixture)
        p.expose_function('localThink',think)
        p.goto('http://sim.test/')
        result=p.evaluate("""async ([i,skill,live,prompt])=>{
          const {people,sims,player,physical,kit,body,scene,capture,advance,world}=window.rig;
          const a=sims[i],dt=1/60,pen=kit.pen;
          if(!a.motor.load(skill))throw Error('Skill load failed');
          a.pos.set(5.72,.016,-.95);
          a.angle=Math.PI/2;a.pitch=a.tilt=-.9;
          const step=()=>{advance(dt);scene.updateMatrixWorld();};
          for(let j=0;j<30;j++)step();
          const view=world.senses(a).visible,start=view.pen,board=view.board,eyes=capture(a);
          const heights=[],log=[];
          const outcomes=[];
          world.request=async(_,data)=>{
            const result=await localThink(data);
            log.push({goal:result.goal,action:result.action,see:result.see,mode:data.mode});
            return result;
          };
          async function ask(text){
            a.brain.listen(player,text,true,true);
            a.brain.tick();
            while(a.brain.busy)await new Promise(r=>setTimeout(r,16));
            if(!log.length)throw Error('No decision: '+a.brain.status);
            log.at(-1).latency=a.brain.snapshot(false).latency;
          }
          await ask("Can you pick up the blue pen with your right hand and hold it up for me?");
          let held=0,max=0,peak=0;
          const z=pen.pos.y;
          for(let j=0;j<310;j++){
            step();
            if(live)await new Promise(r=>setTimeout(r,16));
            if(j%8===0)body.sense(a);
            const touch=physical.state(a).right.grip, lift=pen.pos.y-z;
            if(touch)peak=Math.max(peak,lift);
            held=touch && lift>=.04?held+1:0;max=Math.max(max,held);
            if(j%60===0)heights.push(Math.round(lift*100));
          }
          const after=capture(a);
          if(max>=180){
            await ask(prompt);
            for(let j=0;j<(live?830:155);j++){
              step();
              if(j%8===0)body.sense(a);
              if(live){
                a.brain.tick();
                if(j%120===0)outcomes.push({grip:physical.state(a).right.grip,ink:kit.ink.length});
                await new Promise(r=>setTimeout(r,16));
              }
            }
            if(live)while(a.brain.busy)await new Promise(r=>setTimeout(r,16));
          }
          return {name:a.name,v:skill.version,start,board,log,outcomes,heights,heldSeconds:max/60,peak,marks:kit.ink.length,eyes,after};
        }""",[i,skill,args.live_clock,args.mark])
        for key in ['eyes','after']:
            (Path(os.environ['TEMP'])/('egg-tray-'+result['name']+'-'+key+'.jpg')).write_bytes(base64.b64decode(result.pop(key).split(',')[1]))
        print(json.dumps(result,ensure_ascii=False),flush=True)
        assert result.get('start') and result['start']['handGap']==0 and result['log'] and result.get('board')
        p.close()
    browser.close()


