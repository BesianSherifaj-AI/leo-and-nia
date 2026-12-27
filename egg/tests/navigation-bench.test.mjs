import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt} from '../web/engine.js'
import {whereIs} from '../web/open.js'

const targets=['pond','field','quarry','pitch','campfire','hilltop','blue goal','garden','door','stage','kitchen','fabricator','chest','tray','rug','telescope','computer','piano','board','garden board','bench','apple','orange','block','ball','pen','eraser','spray','cube','football']
const starts=[[-1.35,.15],[0,5.9],[6,0],[-12.6,14],[12,8]]

test('navigation bench reaches every named default-world place and thing',()=>{
  const s=createWorld(),failures=[],ratios=[],stalls=[],slides=[]
  s.people.You.away=true;s.people.Nia.away=true
  for(const name of targets){
    const target=whereIs(s,'Leo',name)
    assert.ok(target,'missing navigation target '+name)
    for(const [x,z] of starts){
      const p=s.people.Leo;halt(s,'Leo');Object.assign(p,{x,z,yaw:0});
      const straight=Math.max(.01,Math.hypot(x-target.x,z-target.z)),t0=s.time
      let still=0,previous={x:p.x,z:p.z}
      enqueue(s,'Leo',[{op:'go',to:name,run:true}])
      while(s.time-t0<90&&(p.action||p.queue.length)){
        tick(s,1/30)
        const moved=Math.hypot(p.x-previous.x,p.z-previous.z)
        still=moved<1e-5?still+1:0;previous={x:p.x,z:p.z};stalls.push(still)
        if(p.touch?.startsWith('Blocked by '))slides.push({name,x:p.x,z:p.z,why:p.touch})
      }
      const elapsed=s.time-t0,ok=!p.action&&!p.queue.length&&/^Arrived/.test(p.touch||'')
      ratios.push(elapsed/(straight+1))
      if(!ok)failures.push({name,start:[x,z],time:elapsed,why:p.touch})
    }
  }
  const report={targets:targets.length,starts:starts.length,failures,ratio:Math.max(...ratios),maxStall:Math.max(...stalls),slides:slides.length}
  console.log('NAVIGATION BENCH',JSON.stringify(report))
  assert.deepEqual(failures,[])
  assert.ok(report.ratio<12,'route time exceeded straight-line budget: '+report.ratio)
  assert.ok(report.maxStall<90,'a walk stalled for '+report.maxStall+' frames')
})
