"""Exercise the controller without a model, using the real renderer, fingers and physics."""
import sys,os,json,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
from tool_knock import perturb
from isolated import fixture,root

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.on('pageerror',lambda e:print(e.stack))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    def route(r):
        if r.request.url.endswith('/physical.js'):
            return r.fulfill(content_type='application/javascript',body=perturb((root/'physical.js').read_text('utf8'),trial))
        return fixture(r)
    p.route('**/*',route)
    save=json.loads((root/'tests/board_start.json').read_text('utf8'))
    grips=json.loads((root/'training/grips.json').read_text())
    failures=[]
    start=int(os.environ.get('EGG_TRIAL_START',0))
    for trial in range(start,start+(int(sys.argv[1]) if len(sys.argv)>1 else 1)):
        p.goto('http://sim.test/')
        res=p.evaluate("""([trial,grips,save,debug,shift])=>{
          const {sims,people,player,advance,scene,physical,body,kit,world,capture}=rig;
          const paper=kit.board.group.children.find(c=>c.geometry.type==='PlaneGeometry').material.map.image;
          function measure(){
            const px=paper.getContext('2d').getImageData(0,0,paper.width,paper.height).data;
            let blue=0;
            for(let j=0;j<px.length;j+=4)if(px[j]<160&&px[j+2]>px[j+1])blue++;
            return blue;
          }
          if(trial===1){
            people.forEach((a,i)=>{a.pos.set(save.people[i].x,.016,save.people[i].z);a.angle=save.people[i].angle;});
            physical.restore(save.physics);
          }else if(trial>1){
            let seed=533+trial*1717;
            const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
            for(const a of sims){
              let x,z;
              do{x=rand()*9-4.5;z=rand()*8-4;}while(!rig.canStand(a,x,z));
              a.pos.set(x,.016,z);a.angle=rand()*6.28;
            }
          }
          const results=[];
          for(const [i,a] of sims.entries()){
            // Isolated vision challenge. Move the resulting test image before
            // Nia starts, without sending her the displacement or the stroke.
            if(i && shift){
              const shifted=kit.ink.map(([surface,mode,x0,y0,x1,y1,r])=>
                surface?[surface,mode,x0,y0,x1,y1,r]:[surface,mode,x0+shift,y0,x1+shift,y1,r]);
              kit.load(shifted,kit.inkVersion+1);
              if(!measure())throw Error('Shifted image outside paper');
            }
            const item=i?kit.eraser:kit.pen;
            if(!a.motor.load(grips[i]))throw Error("bad grip");
            for(let j=0;j<3;j++)advance(1/60);
            const trace=[],sample=()=>[a.pos.x,a.pos.z,a.angle,a.pitch,a.neck,...item.pos.toArray(),a.sensation.right.grip,kit.ink.length,a.joints[2]].map(v=>+Number(v).toFixed(4));
            const start=sample();
            let old='',lift=0,held=0,photo=null;
            // This is an isolated acquisition and recovery exercise. In the
            // live room a study skill is only offered once a tool is held.
            a.study.start(null,null,i?'erase_ink':'draw_circle',true);
            if(!a.study.active)throw Error('Exercise failed to start: '+a.study.status()?.status);
            for(let j=0;j<6900&&a.study.active;j++){
              advance(1/60);
              if(j%9===0&&a.motor.status().active){scene.updateMatrixWorld();body.sense(a);}
              const state=a.study.status();
              if(a.sensation.right.grip){held++;lift=Math.max(lift,item.pos.y-.971);}
              if(((old!==state.status&&trace.length<55)||j%240===0)){
                trace.push([j,state.status,state.ink,...sample(),Object.keys(a.sight).join(',')]);old=state.status;
              }
              if(debug&&state.contact===35&&!photo)photo=capture(a);
            }
            const rows=kit.ink.filter(p=>!p[0]&&p[1]===(i?2:1));
            results.push({...a.study.status(),trace,start,end:sample(),lift:+lift.toFixed(3),held,photo,
              wall:kit.ink.filter(p=>p[0]).length,blue:measure(),points:rows.map(r=>[r[4],r[5]]),brush:rows.length,first:rows[0],last:rows.at(-1),
              ...(debug?{paper:paper.toDataURL('image/jpeg',.9)}:{})});
          }
          return results;
        }""",[trial,grips,{'people':[{k:a[k] for k in ['x','z','angle']} for a in save['people']],'physics':save['physics']},len(sys.argv)<3,int(os.environ.get('EGG_SHIFT_PX',0))])
        leo,nia=res
        import math
        pts=leo.pop('points')
        nia.pop('points')
        if os.environ.get('TRACE_PEN'): print('points',[(i,p) for i,p in enumerate(pts) if i%22==0 or (i and math.dist(p,pts[i-1])>4)])
        if pts:
            u,v=[sum(x)/len(x) for x in zip(*pts)]
            radii=[math.hypot(x-u,y-v)*2380/1536 for x,y in pts]
            r=sum(radii)/len(radii)
            leo.update(rms=round(math.sqrt(sum((d-r)**2 for d in radii)/len(radii)),2),
                        gap=round(math.dist(pts[0],pts[-1])*2380/1536,2),
                        arc=len({int((math.atan2(y-v,x-u)+math.pi)*36/(2*math.pi))%36 for x,y in pts}))
        if not (leo.get('rms',999)<5 and leo['arc']==36 and leo['gap']<10 and all(x['drops'] and x['lifts'] for x in res) and leo['status']=='Blue ink seen' and leo['blue']>1000 and nia['status']=='No blue ink seen'
                and nia['blue']==0 and all(a['lift']>.035 and a['contact']>0 and a['held']>0
                and a['ink']>=5 and a['seen'] and a['brush'] for a in res)):
            failures.append(trial)
        for r in res:
            for k in ['photo','paper']:
                v=r.pop(k,None)
                if v:(Path(os.environ['TEMP'])/('egg-'+str(trial)+r['skill']+k+'.jpg')).write_bytes(base64.b64decode(v.split(',')[1]))
            if len(sys.argv)>2 and trial not in failures:r.pop('trace')
            print(trial,json.dumps(r),flush=True)
    browser.close()
    assert not failures, f'Failed pairs {failures}'
