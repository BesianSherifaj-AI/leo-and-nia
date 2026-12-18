"""Use a real isolated renderer, deterministic responses and a simulated sound.
An optional read-only reference directory lets us replay exactly the same walk.
"""
import json
import sys
from pathlib import Path
import isolated
from explore_awareness import run

reference = len(sys.argv)>1
if reference:
    isolated.root = Path(sys.argv[1]).resolve(strict=True)
skills = json.loads((isolated.root/'training/grips.json').read_text())
carry = """async ([skills,audible])=>{
 const {sims,body,advance,world,physical,command}=rig,a=sims[0],frame=()=>advance(1/60);
 for(const [i,p] of sims.entries())p.motor.load(skills[i]);
 for(let i=0;i<90;i++)frame();
 world.act(a,{type:'pickup',target:'pen'});
 for(let i=0;i<4300&&a.study.active;i++)frame();
 const initial=a.sensation.right.holding,old=a.pos.clone(),started=world.clock();
 a.brain.restore({goal:"Carry the pen backwards",savedAt:started}); const calls=[],actions=[];
 const play=world.act.bind(world);
 world.act=(p,c)=>{actions.push([world.clock()-started,c.type]);return play(p,c)};
 world.capture=()=>'';
 world.request=async(_,s)=>{calls.push({t:world.clock()-started,heard:s.sounds,active:!!a.task,grip:s.senses.right.grip,held:s.senses.right.holding,view:Object.keys(s.senses.visible),goal:s.goal,intent:s.intent});return {action:{type:'wait'},goal:'keep'}};
 world.act(a,{type:'walk',forward:-.60});let gaps=[],lost=false;
 for(let i=0;i<110;i++){
   frame();
   if(i===5&&audible)a.brain.sound({pos:{x:a.pos.x-Math.sin(a.angle),z:a.pos.z-Math.cos(a.angle)}},'Soft thump');
   if(a.task)a.brain.tick();await Promise.resolve();
   let f=body.senses(a).floorGapMm;gaps.push(Math.min(f.left,f.right));
   if(!a.sensation.right.holding)lost=true;
 }
 const d=old.distanceTo(a.pos),held=a.sensation.right.holding;
 a.sensation.right.slipSpeed=.12;body.pose(a,1/60);
 const assist=a.arms.right.assist||0;
 physical.control(a,{side:'right',fingers:[0,0,0,0,0]},true);
 for(let i=0;i<90;i++)frame();
 return {audible,initial,calls,actions,lost,d,held,worst:Math.max(...gaps),assist,release:a.sensation.right.holding||null,endAssist:a.arms.right.assist||0,reflexes:a.brain.snapshot().reflexes};
}"""
persistence = """() => {
 const {sims,advance,world,command,snapshot}=rig,[a,b]=sims;
 command({type:'restore'});for(let i=0;i<600;i++)advance(1/60);
 for(const p of sims)p.brain.reset();
 const eye=(p,x)=>p.brain.survey({apple:{depth:[x,.3,1],eyes:'LR'},board:{depth:[0,1,2],eyes:'LR'}},()=>false);
 const record=(p,id='apple')=>p.brain.snapshot().places.find(x=>x.id===id);
 eye(a,1);eye(b,1);
 for(let i=0;i<600;i++)advance(1/60);
 eye(b,-2);
 for(const p of sims)p.brain.survey({},()=>false);
 command({type:'pause',value:true});
 const before=sims.map(p=>record(p)),save=JSON.parse(JSON.stringify(snapshot(true)));
 [save.people[1],save.people[2]]=[save.people[2],save.people[1]];
 command({type:'restore',state:save});
 const restored=sims.map(p=>record(p)),paused=world.paused;
 command({type:'reset',scope:'skills'});
 const skills=sims.map(p=>record(p));
 command({type:'pause',value:false});eye(a,-2);
 const updated=record(a);
 command({type:'pause',value:true});command({type:'reset',scope:'room'});
 const room=sims.map(p=>({apple:!!record(p),board:!!record(p,'board')}));
 command({type:'reset',scope:'minds'});
 const minds=sims.map(p=>p.brain.snapshot().places.length);
 command({type:'pause',value:false});eye(b,1);command({type:'pause',value:true});
 command({type:'reset',scope:'all'});
 return {before,restored,skills,paused,updated,room,minds,all:sims.map(p=>p.brain.snapshot().places.length)};
}"""
output = {"renderer":str(isolated.root),"control":"fixed wait", "walks":[]}
for audible in (False,True):
    walk = run(carry,[skills,audible])
    output["walks"].append(walk)
    assert walk['initial']==walk['held']=='pen' and not walk['lost'],walk
    assert abs(walk['d']-.6)<.01 and not walk['release'] and not walk['endAssist'],walk
    assert len(walk['calls'])==int(audible and not reference),walk
    if not reference:
        assert 0<walk['assist']<=.045 and walk['worst']<=12,walk
        if audible:
            c=walk['calls'][0]
            assert c['active'] and c['grip'] and c['held']=='pen' and 'behind' in c['heard'][0][1]
            assert c['t']<.15 and c['goal']=='Carry the pen backwards'
if not reference:
    p = output['persistence'] = run(persistence)
    assert p['paused'] and p['before']==p['restored']==p['skills'],p
    a,b=p['restored']
    assert a['confidence']<b['confidence']==p['updated']['confidence']==100
    assert a['where']!=b['where'] and p['updated']['current']
    assert all(x['board'] and not x['apple'] for x in p['room'])
    assert p['minds']==p['all']==[0,0]
print(json.dumps(output,indent=2))
