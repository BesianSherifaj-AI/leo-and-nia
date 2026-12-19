"""Fit only owner-specific motor settings, then compare frozen controllers in new layouts."""
import argparse
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from isolated import fixture, root
sys.path.insert(0, str(root))
from cloud_browser import browser_args

experiment="""async owner=>{
  const {applyPractice,rollbackPractice,verifyPractice,motionRig}=await import('./athletics.js');
  const {sims,objects,scene,command,world,advance}=rig;
  const a=sims.find(p=>p.name===owner),peer=sims.find(p=>p!==a);
  const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
  const tick=n=>{for(let i=0;i<n;i++)advance(1/60);scene.updateMatrixWorld(true)};
  const item=key=>objects.find(o=>o.key===key);
  const settings={jump:['launch',2.26],climb:['period',1.02],grip_bars:['settle',.68],push:['reach',.505],
    wave:['prepare',.85],salute:['prepare',.85],point:['prepare',.85]};
  command({type:'restore'});
  const original=Object.fromEntries(['steps','bars','crate'].map(k=>[k,item(k).pos.clone()]));
  const report={version:1,owner,rig:motionRig(a),skills:[]};
  function run(type,layout,value){
    // Every arm of a matched pair starts with exactly the same fixture,
    // unmodified weights and empty memory. Never feed evaluation back into fit.
    for(const k in original)item(k).pos.copy(original[k]);
    command({type:'reset',scope:'all',fixture:'arena-'+type,variation:layout});
    const key={push:'crate',climb:'steps',grip_bars:'bars'}[type];
    if(layout>=20){
      const i=layout-20;
      const shift=(p)=>{p.x+=[-.37,-.12,.24,.41,.09][i];p.z+=[.18,-.32,.26,-.19,.39][i]};
      if(key)shift(item(key).pos);
      shift(a.pos);
      if(type==='push')item('crate').mass=[18,23,20,22,19][i];
    }
    const [field]=settings[type];
    a.practice={[type]:{[field]:value}};
    tick(16);
    const start=a.pos.clone(),load=item('crate').pos.clone();
    world.act(a,{type});
    assert(a.challengeMove,'Could not start '+owner+' '+type+' '+layout+' '+a.practice.last);
    let peak=0,frames=0,force=0,steps=0,loaded=0,tracked=0;
    while(a.challengeMove&&frames++<690){
      advance(1/60);
      const m=a.challengeMove;
      peak=Math.max(peak,a.pos.y-start.y);
      if(m?.legs)steps=Math.max(steps,Math.round((a.pos.y-start.y)/.16));
      if(m?.supportN)force=Math.max(force,m.supportN);
      if(type==='push')force=Math.max(force,m?.force||0);
      if(m?.loaded)loaded=m.loaded;
      if(m?.tracked)tracked=m.tracked;
    }
    tick(36);
    const result=a.practice[type],s=world.senses(a);
    const footGap=Math.max(Math.abs(s.floorGapMm.left),Math.abs(s.floorGapMm.right))/1000;
    const row={layout,ok:result.passed===1&&result.attempts===1&&!a.challengeMove,
      grounded:s.movementSkill.grounded,seconds:frames/60};
    if(type==='jump')Object.assign(row,{peak,distance:a.pos.distanceTo(start)});
    else if(type==='climb')Object.assign(row,{peak,steps,footGap});
    else if(type==='grip_bars')Object.assign(row,{peak,force,loaded});
    else if(type==='push')Object.assign(row,{force,distance:item('crate').pos.distanceTo(load)});
    else row.tracked=tracked;
    assert(row.ok&&row.grounded,type+' '+JSON.stringify(row)+' '+a.practice.last);
    return {row,next:result[field]};
  }
  for(const [type,[field,initial]] of Object.entries(settings)){
    const training=[],pairs=[];
    let value=initial;
    for(let layout=0;layout<3;layout++){
      const r=run(type,layout,value);training.push(r.row);value=r.next;
    }
    for(let layout=20;layout<25;layout++){
      const first=layout%2?value:initial,second=layout%2?initial:value;
      const one=run(type,layout,first).row,two=run(type,layout,second).row;
      pairs.push({baseline:layout%2?two:one,candidate:layout%2?one:two});
    }
    console.log(owner,type,field,initial,'->',value,JSON.stringify(pairs[0]));
    report.skills.push({type,before:initial,after:value,training,pairs});
  }
  const result=verifyPractice(a,report);
  assert(result.ok,result.reason);
  command({type:'reset',scope:'all'});tick(5);
  const previous={last:'Prior local memory',other:{passed:1,nested:[1,2,3]}};
  a.practice=structuredClone(previous);
  const originalState=JSON.stringify(previous);
  const untouched=()=>JSON.stringify(a.practice)===originalState;
  assert(!applyPractice(peer,report).ok,'cross-owner transfer');
  for(const change of [
    r=>{r.rig='wrong'},r=>{r.skills[0].after=999},
    r=>{r.skills[1].pairs[0].candidate.ok=false},
    r=>{r.skills[0].pairs[0].baseline.layout=0},
    r=>{r.skills[2].training.pop()},r=>{r.skills.pop()}
  ]){
    const damaged=structuredClone(report);change(damaged);
    assert(!applyPractice(a,damaged).ok&&untouched(),'failed report changed prior skills');
  }
  const installed=applyPractice(a,report);
  assert(installed.ok,'validated import '+installed.reason);
  for(const [type,fields] of Object.entries(result.gains))for(const [key,x] of Object.entries(fields))
    assert(a.practice[type][key]===x,'transfer mismatch');
  assert(!applyPractice(a,report).ok,'duplicate import');
  assert(rollbackPractice(a).ok&&untouched(),'rollback did not restore all previous skill state');
  return {report,gains:result.gains};
}"""

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('owner',choices=['Leo','Nia'])
    cli.add_argument('--output-dir',type=Path,default=root/'training')
    args=cli.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=browser_args())
        page=browser.new_page()
        page.on('pageerror',lambda error: print(error.stack,flush=True))
        page.on('console',lambda msg: print(msg.text,flush=True) if msg.type=='log' else None)
        page.add_init_script("window.__SIM_ENGINE='isolated';window.__SIM_SOLO="+json.dumps(args.owner))
        page.route('**/*',fixture)
        page.goto('http://sim.test/')
        result=page.evaluate(experiment,args.owner)
        browser.close()
    args.output_dir.mkdir(parents=True,exist_ok=True)
    output=args.output_dir/f'motion-{args.owner}.json'
    temporary=output.with_suffix('.json.partial')
    temporary.write_text(json.dumps(result['report'],separators=(',',':')),encoding='utf-8')
    temporary.replace(output)
    print(json.dumps({'owner':args.owner,'trials':91,'accepted':result['gains'],'report':str(output)}))

if __name__=='__main__':
    main()
